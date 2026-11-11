const { readFileSync } = jest.requireActual('fs');
const { createContext, runInContext } = jest.requireActual('vm');

const SOURCE: string = readFileSync('google-apps-script/Code.gs', 'utf8');
const REQUEST = {
  token: 'jeton',
  action: 'coach',
  system: 'Consigne et carnet',
  messages: [{ role: 'user', content: 'Bonjour' }],
};

const fetchMock = jest.fn();
const http = (status: number, body: unknown) => ({
  getResponseCode: () => status,
  getContentText: () => JSON.stringify(body),
});
const claude = (text: string, stop_reason = 'end_turn') =>
  http(200, {
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text },
    ],
    stop_reason,
  });
const gemini = (content: string) =>
  http(200, { choices: [{ message: { content }, finish_reason: 'stop' }] });

/** Exécute Code.gs avec des services Google simulés. */
function callScript(body: object, props: Record<string, string>) {
  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key: string) => props[key] ?? null,
      }),
    },
    UrlFetchApp: { fetch: fetchMock },
    ContentService: {
      createTextOutput: (text: string) => ({ setMimeType: () => text }),
      MimeType: { JSON: 'json' },
    },
    LockService: {
      getScriptLock: () => {
        throw new Error('Le coach ne doit pas prendre le verrou');
      },
    },
    doPost: undefined as unknown,
  };
  runInContext(SOURCE, createContext(sandbox));
  const doPost = sandbox.doPost as (e: object) => string;
  return JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }));
}

const KEYS = {
  SYNC_TOKEN: 'jeton',
  CLAUDE_API_KEY: 'cle-claude',
  GEMINI_API_KEY: 'cle-gemini',
};
const options = (call: number) => fetchMock.mock.calls[call][1];

beforeEach(() => {
  fetchMock.mockReset();
});

describe('coach dans le script Google', () => {
  it('interroge Claude en premier', () => {
    fetchMock.mockReturnValue(claude(' Respire. '));

    expect(callScript(REQUEST, KEYS)).toEqual({ ok: true, text: 'Respire.' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(options(0).headers).toMatchObject({
      'x-api-key': 'cle-claude',
      'anthropic-version': '2026-10-21',
    });
    expect(options(0).headers['anthropic-beta']).toContain(
      'server-side-fallback',
    );
    const payload = JSON.parse(options(0).payload);
    expect(payload).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      system: REQUEST.system,
      messages: REQUEST.messages,
    });
    expect(payload.temperature).toBeUndefined();
  });

  it('passe à Gemini si Claude refuse la clé', () => {
    fetchMock
      .mockReturnValueOnce(http(401, { error: 'clé invalide' }))
      .mockReturnValue(gemini('Gemini répond.'));

    expect(callScript(REQUEST, KEYS)).toEqual({
      ok: true,
      text: 'Gemini répond.',
    });

    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
    expect(options(1).headers.Authorization).toBe('Bearer cle-gemini');
    const payload = JSON.parse(options(1).payload);
    expect(payload.model).toBe('gemini-3.6-flash');
    expect(payload.messages[0]).toEqual({
      role: 'system',
      content: REQUEST.system,
    });
  });

  it('passe à Gemini si Claude ne répond pas à temps', () => {
    fetchMock
      .mockImplementationOnce(() => {
        throw new Error('Timeout');
      })
      .mockReturnValue(gemini('Gemini répond.'));

    expect(callScript(REQUEST, KEYS).text).toBe('Gemini répond.');
  });

  it('ne renvoie pas un refus de sécurité à Gemini', () => {
    fetchMock.mockReturnValue(claude('', 'refusal'));

    expect(callScript(REQUEST, KEYS)).toMatchObject({ ok: false, final: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('passe au service gratuit si Gemini échoue', () => {
    fetchMock
      .mockReturnValueOnce(http(503, { error: 'forte demande' }))
      .mockReturnValue(gemini('Réponse gratuite.'));

    const reply = callScript(REQUEST, {
      SYNC_TOKEN: 'jeton',
      GEMINI_API_KEY: 'cle-gemini',
      FREE_API_URL: 'https://gratuit.example/v1/chat/completions',
      FREE_MODEL: 'modele-libre',
    });

    expect(reply).toEqual({ ok: true, text: 'Réponse gratuite.' });
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://gratuit.example/v1/chat/completions',
    );
    expect(JSON.parse(options(1).payload).model).toBe('modele-libre');
    expect(options(1).headers.Authorization).toBeUndefined();
  });

  it('passe à NVIDIA si Gemini échoue, sans raisonnement', () => {
    fetchMock
      .mockReturnValueOnce(http(503, { error: 'forte demande' }))
      .mockReturnValue(gemini('<think>calcul</think> Nemotron répond.'));

    const reply = callScript(REQUEST, {
      SYNC_TOKEN: 'jeton',
      GEMINI_API_KEY: 'cle-gemini',
      NVIDIA_API_KEY: 'cle-nvidia',
      FREE_API_URL: 'https://gratuit.example/v1/chat/completions',
    });

    expect(reply).toEqual({ ok: true, text: 'Nemotron répond.' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://integrate.api.nvidia.com/v1/chat/completions',
    );
    expect(options(1).headers.Authorization).toBe('Bearer cle-nvidia');
    const payload = JSON.parse(options(1).payload);
    expect(payload).toMatchObject({
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(payload.messages[0]).toEqual({
      role: 'system',
      content: REQUEST.system,
    });
  });

  it('fonctionne avec la seule clé NVIDIA', () => {
    fetchMock.mockReturnValue(gemini('Nemotron répond.'));

    const reply = callScript(REQUEST, {
      SYNC_TOKEN: 'jeton',
      NVIDIA_API_KEY: 'cle-nvidia',
    });

    expect(reply.text).toBe('Nemotron répond.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fonctionne avec une seule clé', () => {
    fetchMock.mockReturnValue(gemini('Gemini répond.'));

    const reply = callScript(REQUEST, {
      SYNC_TOKEN: 'jeton',
      GEMINI_API_KEY: 'cle-gemini',
    });

    expect(reply.text).toBe('Gemini répond.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('ne laisse sortir ni clé ni corps d’erreur', () => {
    fetchMock.mockReturnValue(http(500, { error: 'détail cle-claude' }));

    const reply = JSON.stringify(callScript(REQUEST, KEYS));

    expect(reply).toContain('500');
    expect(reply).not.toContain('cle-');
    expect(reply).not.toContain('détail');
  });

  it('refuse un mauvais jeton avant tout appel payant', () => {
    expect(callScript({ ...REQUEST, token: 'faux' }, KEYS).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signale des clés manquantes', () => {
    const reply = callScript(REQUEST, { SYNC_TOKEN: 'jeton' });

    expect(reply.ok).toBe(false);
    expect(reply.error).toContain('CLAUDE_API_KEY');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
