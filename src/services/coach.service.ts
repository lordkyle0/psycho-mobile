import { z } from 'zod';
import { env } from '@/config/env';
import { ARCHETYPES, type Profile } from '@/content/archetypes';
import { COACH_UNAVAILABLE, coachSystemPrompt } from '@/content/coach';
import { buildProgram } from '@/content/program';
import { useCoachMemoryStore } from '@/stores/coach-memory.store';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import {
  addDays,
  formatLongDate,
  parseDayKey,
  PERIOD_LABELS,
  PERIODS,
  periodKey,
  toDayKey,
} from '@/utils/dates';
import { fetchWithTimeout } from '@/utils/fetch';
import {
  archetypeAverages,
  currentStreak,
  GOAL_STATUS_LABELS,
  listCheckins,
  listGoals,
  recentPlenitude,
  type Checkin,
} from './journal.service';

export type CoachTurn = { role: 'user' | 'assistant'; content: string };
export type CoachReply =
  | { ok: true; text: string }
  /** `final` : un refus de sécurité n'est pas renvoyé au service suivant. */
  | { ok: false; message: string; final?: boolean };

type CoachService = (system: string, turns: CoachTurn[]) => Promise<CoachReply>;

const MAX_TURNS = 12;
const MAX_NOTE_LENGTH = 240;
const TIMEOUT_MS = 180_000;
/** Les modèles à raisonnement dépensent ce budget avant de répondre : à 300, la réponse sort vide. */
const MAX_TOKENS = 2048;
/** Le script peut essayer Claude puis Gemini, à 120 s maximum chacun. */
const SCRIPT_TIMEOUT_MS = 270_000;

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
});

const scriptResponseSchema = z.object({
  ok: z.boolean(),
  text: z.string().nullish(),
  error: z.string().nullish(),
  final: z.boolean().nullish(),
});

function clip(text: string | null): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > MAX_NOTE_LENGTH
    ? `${clean.slice(0, MAX_NOTE_LENGTH)}…`
    : clean;
}

function score(label: string, value: number | null, unit = '/5'): string[] {
  return value == null ? [] : [`${label} ${value}${unit}`];
}

function describeCheckin(c: Checkin): string {
  const scores = [
    ...score('humeur', c.mood),
    ...score('énergie', c.energy),
    ...score('stress', c.stress),
    ...score('sommeil', c.sleep_hours, ' h'),
  ];
  const notes = (
    [
      ['Intention', c.intention],
      ['Gratitude', c.gratitude],
      ['Victoires', c.wins],
      ['Leçons', c.lessons],
      ['Notes', c.notes],
    ] as const
  )
    .filter(([, value]) => clip(value))
    .map(([label, value]) => `${label} : ${clip(value)}`);
  return [
    `- ${c.date} : ${scores.join(', ') || 'pas de notes'}`,
    ...notes,
  ].join('. ');
}

/** Résumé du carnet joint à chaque question, recalculé et jamais stocké. */
export function buildCoachContext(today: string, profile: Profile): string {
  const date = parseDayKey(today);
  const dayKey = (days: number) => toDayKey(addDays(date, days));
  const program = buildProgram(
    today,
    profile,
    recentPlenitude(7, today),
    usePlanStore.getState().plans[today],
    usePlanStore.getState().shown,
  );

  const checkins = listCheckins(dayKey(-6), today).map(describeCheckin);

  const archetypes = archetypeAverages(dayKey(-13), today).map(a => {
    const { name, shadowActive, shadowPassive } = ARCHETYPES[a.archetype];
    const parts = [
      ...score('plénitude', a.plenitude),
      ...score(`ombre par excès (${shadowActive.name})`, a.shadow_active),
      ...score(`ombre par manque (${shadowPassive.name})`, a.shadow_passive),
    ];
    return `- ${name} : ${parts.join(', ')}, sur ${a.days} jour(s)`;
  });

  const goals = PERIODS.flatMap(period =>
    listGoals(period, periodKey(period, date))
      .filter(g => g.status !== 'dropped')
      .map(
        g =>
          `- ${PERIOD_LABELS[period]} : ${clip(g.title)} (${
            GOAL_STATUS_LABELS[g.status]
          }, ${g.progress} %)`,
      ),
  );

  return [
    `Aujourd'hui : ${formatLongDate(date)}.`,
    `Série en cours : ${currentStreak(today)} jour(s).`,
    `Archétype du jour : ${program.focus.name} (${program.focusReason}).`,
    `Parole du jour : « ${program.verse.text} » (${program.verse.ref}).`,
    `Sagesse du jour : « ${program.philosophy.text} » (${program.philosophy.author}).`,
    '',
    'Bilans des 7 derniers jours :',
    ...(checkins.length ? checkins : ['- aucun']),
    '',
    'Archétypes sur 14 jours :',
    ...(archetypes.length ? archetypes : ['- aucune note']),
    '',
    'Objectifs en cours :',
    ...(goals.length ? goals : ['- aucun']),
  ].join('\n');
}

/** Les gabarits de chat exigent une alternance stricte commençant par l'utilisateur. */
export function normalizeTurns(turns: CoachTurn[]): CoachTurn[] {
  const merged: CoachTurn[] = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last?.role === turn.role) {
      merged[merged.length - 1] = {
        ...last,
        content: `${last.content}\n\n${turn.content}`,
      };
    } else if (merged.length > 0 || turn.role === 'user') {
      merged.push(turn);
    }
  }
  const recent = merged.slice(-MAX_TURNS);
  return recent[0]?.role === 'user' ? recent : recent.slice(1);
}

const TOO_SLOW = 'Le coach a mis trop de temps à répondre.';

function unreachable(): CoachReply {
  return { ok: false, message: 'Coach injoignable : vérifie ta connexion.' };
}

/** Le détail technique reste dans les journaux de développement, jamais à l'écran. */
function unavailable(detail: string): CoachReply {
  if (__DEV__) console.warn(`Coach : ${detail}`);
  return { ok: false, message: COACH_UNAVAILABLE };
}

function failure(e: unknown): CoachReply {
  if (e instanceof Error && e.name === 'AbortError') {
    return { ok: false, message: TOO_SLOW };
  }
  if (e instanceof z.ZodError || e instanceof SyntaxError) {
    return unavailable('réponse illisible');
  }
  return unreachable();
}

/** Le script garde les clés Claude et Gemini : l'APK ne contient que le jeton de synchronisation. */
const askScript: CoachService = async (system, turns) => {
  try {
    const res = await fetchWithTimeout(
      env.syncUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          token: env.syncToken,
          action: 'coach',
          system,
          messages: turns,
        }),
      },
      SCRIPT_TIMEOUT_MS,
    );
    if (!res.ok) return unavailable(`script HTTP ${res.status}`);
    const data = scriptResponseSchema.parse(await res.json());
    if (data.final) {
      // Seul un refus de sécurité s'adresse à la personne ; les autres erreurs décrivent la configuration.
      return {
        ok: false,
        message: data.error ?? COACH_UNAVAILABLE,
        final: true,
      };
    }
    if (!data.ok) return unavailable(data.error ?? 'script sans réponse');
    // Une ancienne version du script traite la demande comme une synchronisation, sans texte.
    return data.text
      ? { ok: true, text: data.text.replace(/\*\*/g, '') }
      : unavailable('script à redéployer');
  } catch (e) {
    return failure(e);
  }
};

const askLocal: CoachService = async (system, turns) => {
  try {
    const res = await fetchWithTimeout(
      env.coachEndpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.coachToken
            ? { Authorization: `Bearer ${env.coachToken}` }
            : {}),
        },
        body: JSON.stringify({
          model: env.coachModel,
          temperature: 0.6,
          max_tokens: MAX_TOKENS,
          stream: false,
          messages: [{ role: 'system', content: system }, ...turns],
        }),
      },
      TIMEOUT_MS,
    );
    if (!res.ok) return unavailable(`serveur local HTTP ${res.status}`);
    const { choices } = responseSchema.parse(await res.json());
    const [{ message, finish_reason: finish }] = choices;
    const text = (message.content ?? '')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .trim();
    if (!text) {
      return {
        ok: false,
        message:
          finish === 'length'
            ? 'Le coach n’a pas fini de réfléchir. Réessaie avec une question plus courte.'
            : 'Le coach n’a rien répondu. Réessaie.',
      };
    }
    return { ok: true, text };
  } catch (e) {
    return failure(e);
  }
};

/** Essaie le script (Claude, puis Gemini), puis le serveur privé, selon ce que .env renseigne. */
export async function askCoach(
  turns: CoachTurn[],
  today: string = toDayKey(),
): Promise<CoachReply> {
  const { name, profile, coachMemory } = useSettingsStore.getState();
  const { notes } = useCoachMemoryStore.getState();
  const memory =
    coachMemory && notes.length
      ? `\n\n<memoire>\n${notes
          .map(note => `- ${note}`)
          .join('\n')}\n</memoire>`
      : '';
  const system = `${coachSystemPrompt(name)}\n\n<carnet>\n${buildCoachContext(
    today,
    profile ?? 'integral',
  )}\n</carnet>${memory}`;
  return askCoachWith(system, turns);
}

/** Même chemin que le coach (script, puis serveur local en développement), avec une autre consigne. */
export async function askCoachWith(
  system: string,
  turns: CoachTurn[],
): Promise<CoachReply> {
  if (!env.isCoachConfigured) {
    return { ok: false, message: COACH_UNAVAILABLE };
  }
  const recent = normalizeTurns(turns);
  const services = [
    ...(env.isCoachScript ? [askScript] : []),
    ...(__DEV__ && env.isCoachLocal ? [askLocal] : []),
  ];

  let reply = unreachable();
  for (const ask of services) {
    reply = await ask(system, recent);
    if (reply.ok || reply.final) break;
    // Sans ce journal, un script en panne basculerait sur le serveur privé sans que rien ne le signale.
    if (__DEV__) console.warn(`Coach : ${reply.message}`);
  }
  return reply;
}
