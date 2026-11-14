import { z } from 'zod';
import {
  archetypesForProfile,
  type ArchetypeKey,
  type Profile,
} from '@/content/archetypes';
import { COACH_UNAVAILABLE, goalsSystemPrompt } from '@/content/coach';
import { useSettingsStore } from '@/stores/settings.store';
import { periodKey, toDayKey } from '@/utils/dates';
import { askCoachWith, buildCoachContext } from './coach.service';
import {
  guessMeasure,
  isMeasureMetric,
  MEASURE_METRICS,
  periodDays,
  type GoalMeasure,
} from './goal-measure.service';

const MAX_SUGGESTIONS = 3;
const MAX_TITLE_LENGTH = 80;
const MAX_WHY_LENGTH = 160;

export type GoalSuggestion = {
  title: string;
  archetype: ArchetypeKey | null;
  /** Ce qui, dans le carnet, motive la suggestion. */
  why: string;
  /** Suivi automatique d'après les bilans, quand l'objectif s'y prête. */
  measure: GoalMeasure | null;
};

/** Ajouté à la consigne : le coach dit comment l'app peut suivre seule chaque objectif. */
export const MEASURE_PROMPT = `
Quand un objectif se vérifie avec le bilan du soir, ajoute-lui un champ "measure" pour que l'application le suive seule :
{"metric": "...", "threshold": n, "days": n}
- metric : sleep_hours (heures de sommeil, threshold de 4 à 10), mood (humeur, 1 à 5), energy (énergie, 1 à 5), stress (stress, 1 à 5, à ne pas dépasser), bilan (bilan du soir validé, threshold null), practices (pratiques cochées sur 6, 1 à 6) ;
- days : nombre de jours de la période où le seuil doit être atteint ;
- l'intitulé dit la même chose, par exemple « Dormir 7 h au moins 4 nuits » avec {"metric": "sleep_hours", "threshold": 7, "days": 4}.
Sinon, "measure": null.`;

export type GoalSuggestionsResult =
  | { ok: true; suggestions: GoalSuggestion[] }
  | { ok: false; message: string };

const replySchema = z.object({
  goals: z.array(
    z.object({
      title: z.string(),
      archetype: z.string().nullish(),
      why: z.string().nullish(),
      measure: z
        .object({
          metric: z.string(),
          threshold: z.number().nullish(),
          days: z.number().nullish(),
        })
        .nullish(),
    }),
  ),
});

type RawMeasure = z.infer<typeof replySchema>['goals'][number]['measure'];

/** Mesure du coach, bornée ; à défaut, celle que l'intitulé laisse deviner. */
function readMeasure(
  raw: RawMeasure,
  title: string,
  period: 'day' | 'week',
): GoalMeasure | null {
  if (!raw || !isMeasureMetric(raw.metric)) return guessMeasure(title, period);
  const info = MEASURE_METRICS[raw.metric];
  const total = periodDays(period, periodKey(period, new Date())).length;
  const threshold =
    raw.metric === 'bilan'
      ? null
      : Math.min(info.max, Math.max(info.min, raw.threshold ?? info.fallback));
  const days = Math.round(raw.days ?? total);
  return {
    metric: raw.metric,
    threshold,
    days: Math.min(total, Math.max(1, days)),
  };
}

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Lit la réponse du coach : titres nettoyés, archétype du profil ou rien, sans doublon. */
export function parseGoalSuggestions(
  text: string,
  profile: Profile,
  existing: string[],
  period: 'day' | 'week' = 'week',
): GoalSuggestion[] {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return [];
  const keys: string[] = archetypesForProfile(profile).map(a => a.key);
  const out: GoalSuggestion[] = [];
  for (const goal of parsed.data.goals) {
    const title = goal.title.replace(/\*\*/g, '').trim();
    if (!title || title.length > MAX_TITLE_LENGTH) continue;
    if ([...existing, ...out.map(o => o.title)].some(t => sameTitle(t, title)))
      continue;
    out.push({
      title,
      archetype:
        goal.archetype && keys.includes(goal.archetype)
          ? (goal.archetype as ArchetypeKey)
          : null,
      why: (goal.why ?? '')
        .replace(/\*\*/g, '')
        .trim()
        .slice(0, MAX_WHY_LENGTH),
      measure: readMeasure(goal.measure, title, period),
    });
    if (out.length === MAX_SUGGESTIONS) break;
  }
  return out;
}

/** Demande au coach des objectifs pour la période, d'après le carnet. Rien n'est ajouté ici. */
export async function suggestGoals(
  period: 'day' | 'week',
  periodLabel: string,
  existing: string[],
): Promise<GoalSuggestionsResult> {
  const { name, profile: stored } = useSettingsStore.getState();
  const profile = stored ?? 'integral';
  const system = `${goalsSystemPrompt(
    name,
    period,
    periodLabel,
    archetypesForProfile(profile)
      .map(a => `${a.key} (${a.name})`)
      .join(', '),
    existing,
    buildCoachContext(toDayKey(), profile),
  )}\n${MEASURE_PROMPT}`;
  const reply = await askCoachWith(system, [
    { role: 'user', content: 'Propose-moi des objectifs.' },
  ]);
  if (!reply.ok) return { ok: false, message: reply.message };
  const suggestions = parseGoalSuggestions(
    reply.text,
    profile,
    existing,
    period,
  );
  return suggestions.length
    ? { ok: true, suggestions }
    : { ok: false, message: COACH_UNAVAILABLE };
}
