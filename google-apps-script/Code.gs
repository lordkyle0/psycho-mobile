/**
 * Psycho — synchronisation Google Sheets.
 *
 * Installation :
 *  1. Crée un Google Sheet vide, puis Extensions > Apps Script.
 *  2. Colle ce fichier dans Code.gs.
 *  3. Paramètres du projet (⚙️) > Propriétés du script > ajoute SYNC_TOKEN = <un secret long et aléatoire>.
 *  4. Déployer > Nouveau déploiement > Type « Application Web »
 *       - Exécuter en tant que : Moi
 *       - Qui a accès : Tout le monde
 *  5. Dans le fichier .env de l'app : PSYCHO_SHEETS_SYNC_URL=<URL …/exec> et
 *     PSYCHO_SHEETS_SYNC_TOKEN=<SYNC_TOKEN>, puis reconstruire l'app (npm start -- --reset-cache).
 *
 * Après toute modification du script : Déployer > Gérer les déploiements > Modifier > Nouvelle version.
 *
 * Coach : ajoute CLAUDE_API_KEY et GEMINI_API_KEY dans les propriétés du script. Les clés restent ici,
 * hors de l'APK. La clé Gemini doit venir d'un projet avec facturation : sur l'offre gratuite, Google
 * peut relire le contenu. GEMINI_MODEL est facultatif.
 * NVIDIA (build.nvidia.com, Nemotron 3.5 Super VL) : ajoute NVIDIA_API_KEY (clé « nvapi-… »).
 * NVIDIA_MODEL est facultatif. L'offre d'essai NVIDIA n'est pas prévue pour des données personnelles.
 * Dernier recours facultatif : FREE_API_URL (…/chat/completions), FREE_MODEL et FREE_API_KEY d'un service
 * compatible OpenAI. Vérifie ses conditions : une offre gratuite peut conserver ou relire les échanges.
 */

var TABLES = ['checkins', 'archetype_scores', 'program_log', 'goals', 'reviews'];
var SYNCED_AT = '_synced_at';
var CLAUDE_MODEL = 'claude-opus-5-5';
var GEMINI_MODEL = 'gemini-3.6-flash';
var NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
var NVIDIA_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
var COACH_MAX_TOKENS = 16000;
// Quatre services au plus : 60 s chacun laissent le temps de tous les essayer avant que l'app abandonne (270 s).
var COACH_TIMEOUT_SECONDS = 60;

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var expected = PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN');
    if (!expected) return json_({ ok: false, error: 'SYNC_TOKEN non défini dans les propriétés du script' });
    if (body.token !== expected) return json_({ ok: false, error: 'Jeton invalide' });
    // Sans verrou : une réponse du coach est trop longue pour bloquer la synchronisation.
    if (body.action === 'coach') return json_(coach_(body));

    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var serverTime = new Date().toISOString();
      var changes = body.changes || {};
      var since = body.since || '';
      var out = {};

      TABLES.forEach(function (table) {
        var sheet = getSheet_(ss, table);
        var rows = changes[table] || [];
        if (rows.length) upsert_(sheet, rows, serverTime);
        out[table] = readSince_(sheet, since);
      });

      return json_({ ok: true, serverTime: serverTime, changes: out });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

/** Permet de vérifier le déploiement depuis un navigateur. */
function doGet() {
  return json_({ ok: true, service: 'psycho-sync', tables: TABLES });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Essaie Claude, Gemini, NVIDIA, puis le service gratuit. Rien n'est écrit dans la feuille ni dans les journaux. */
function coach_(body) {
  var props = PropertiesService.getScriptProperties();
  var claudeKey = props.getProperty('CLAUDE_API_KEY');
  var geminiKey = props.getProperty('GEMINI_API_KEY');
  var nvidiaKey = props.getProperty('NVIDIA_API_KEY');
  var freeUrl = props.getProperty('FREE_API_URL');
  if (!claudeKey && !geminiKey && !nvidiaKey && !freeUrl) {
    return {
      ok: false,
      error: 'Ajoute CLAUDE_API_KEY, GEMINI_API_KEY, NVIDIA_API_KEY ou FREE_API_URL dans les propriétés du script.',
    };
  }
  var reply;
  if (claudeKey) {
    reply = attempt_(askClaude_, claudeKey, body);
    if (reply.ok || reply.final) return reply;
  }
  if (geminiKey) {
    reply = attempt_(askGemini_, geminiKey, body);
    if (reply.ok || reply.final) return reply;
  }
  if (nvidiaKey) {
    reply = attempt_(askNvidia_, nvidiaKey, body);
    if (reply.ok || reply.final) return reply;
  }
  if (freeUrl) reply = attempt_(askFree_, props.getProperty('FREE_API_KEY'), body);
  return reply;
}

function attempt_(ask, key, body) {
  try {
    return ask(key, body);
  } catch (err) {
    return { ok: false, error: 'Service du coach injoignable.' };
  }
}

function askClaude_(key, body) {
  var res = post_(
    'https://api.anthropic.com/v1/messages',
    {
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
    },
    {
      model: CLAUDE_MODEL,
      max_tokens: COACH_MAX_TOKENS,
      output_config: { effort: 'low' },
      fallbacks: 'default',
      system: body.system,
      messages: body.messages,
    }
  );
  if (res.status !== 200) return refused_(res.status);
  if (res.data.stop_reason === 'refusal') {
    return {
      ok: false,
      final: true,
      error: 'Le coach ne peut pas répondre à cette demande. Reformule-la, ou parles-en à quelqu’un de confiance.',
    };
  }
  var text = res.data.content
    .filter(function (block) {
      return block.type === 'text';
    })
    .map(function (block) {
      return block.text;
    })
    .join('');
  return textReply_(text, res.data.stop_reason === 'max_tokens');
}

function askGemini_(key, body) {
  var model = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || GEMINI_MODEL;
  var res = post_(
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    { Authorization: 'Bearer ' + key },
    {
      model: model,
      max_tokens: COACH_MAX_TOKENS,
      messages: [{ role: 'system', content: body.system }].concat(body.messages),
    }
  );
  if (res.status !== 200) return refused_(res.status);
  var choice = res.data.choices[0];
  return textReply_(choice.message.content || '', choice.finish_reason === 'length');
}

/** Nemotron sur build.nvidia.com. Sans raisonnement : la réponse arrive plus vite et seul le texte final compte. */
function askNvidia_(key, body) {
  var model = PropertiesService.getScriptProperties().getProperty('NVIDIA_MODEL') || NVIDIA_MODEL;
  return askOpenAI_(NVIDIA_URL, model, key, body, {
    temperature: 0.6,
    top_p: 0.95,
    max_tokens: 4096,
    chat_template_kwargs: { enable_thinking: false },
  });
}

/** Dernier recours : service compatible OpenAI (OpenCode Zen, OpenRouter, Groq…), réglé par FREE_API_URL, FREE_MODEL et FREE_API_KEY. */
function askFree_(key, body) {
  var props = PropertiesService.getScriptProperties();
  return askOpenAI_(props.getProperty('FREE_API_URL'), props.getProperty('FREE_MODEL'), key, body, {
    max_tokens: COACH_MAX_TOKENS,
  });
}

function askOpenAI_(url, model, key, body, options) {
  var payload = {
    model: model,
    messages: [{ role: 'system', content: body.system }].concat(body.messages),
  };
  Object.keys(options).forEach(function (name) {
    payload[name] = options[name];
  });
  var res = post_(url, key ? { Authorization: 'Bearer ' + key } : {}, payload);
  if (res.status !== 200) return refused_(res.status);
  var choice = res.data.choices[0];
  // Certains modèles laissent leur raisonnement entre balises <think> dans la réponse.
  var text = (choice.message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  return textReply_(text, choice.finish_reason === 'length');
}

function post_(url, headers, payload) {
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: headers,
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    timeoutSeconds: COACH_TIMEOUT_SECONDS,
  });
  var status = res.getResponseCode();
  return { status: status, data: status === 200 ? JSON.parse(res.getContentText()) : null };
}

function refused_(status) {
  return { ok: false, error: 'Le service du coach a refusé la demande (HTTP ' + status + ').' };
}

function textReply_(text, truncated) {
  var clean = text.trim();
  if (clean) return { ok: true, text: clean };
  return {
    ok: false,
    error: truncated
      ? 'Le coach n’a pas fini de réfléchir. Réessaie avec une question plus courte.'
      : 'Le coach n’a rien répondu. Réessaie.',
  };
}

function getSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, 3).setValues([['id', 'updated_at', SYNCED_AT]]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function headers_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
}

/** Insère ou remplace les lignes par id, en ajoutant les colonnes manquantes. */
function upsert_(sheet, rows, serverTime) {
  var headers = headers_(sheet);
  var oldWidth = headers.length;
  rows.forEach(function (r) {
    Object.keys(r).forEach(function (k) {
      if (headers.indexOf(k) === -1) headers.push(k);
    });
  });
  if (headers.indexOf(SYNCED_AT) === -1) headers.push(SYNCED_AT);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');

  var lastRow = sheet.getLastRow();
  var data = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, oldWidth).getValues() : [];
  data = data.map(function (row) {
    while (row.length < headers.length) row.push('');
    return row;
  });
  var idCol = headers.indexOf('id');
  var updCol = headers.indexOf('updated_at');
  var index = {};
  data.forEach(function (row, i) {
    index[String(row[idCol])] = i;
  });

  rows.forEach(function (r) {
    var id = String(r.id);
    var existing = index[id];
    // Dernier écrit gagne : on ignore une version plus ancienne que celle déjà présente.
    if (existing !== undefined && String(data[existing][updCol]) > String(r.updated_at)) return;
    var line = headers.map(function (h) {
      if (h === SYNCED_AT) return serverTime;
      var v = r[h];
      return v === null || v === undefined ? '' : String(v);
    });
    if (existing !== undefined) {
      data[existing] = line;
    } else {
      index[id] = data.length;
      data.push(line);
    }
  });

  if (data.length) {
    var range = sheet.getRange(2, 1, data.length, headers.length);
    range.setNumberFormat('@');
    range.setValues(data);
  }
}

function readSince_(sheet, since) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var headers = headers_(sheet);
  var syncedCol = headers.indexOf(SYNCED_AT);
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var out = [];
  values.forEach(function (row) {
    if (since && syncedCol !== -1 && String(row[syncedCol]) <= since) return;
    var obj = {};
    headers.forEach(function (h, i) {
      if (h !== SYNCED_AT) obj[h] = row[i] === '' ? null : String(row[i]);
    });
    out.push(obj);
  });
  return out;
}
