import { z } from 'zod';
import {
  archetypesForProfile,
  type ArchetypeKey,
  type Profile,
} from '@/content/archetypes';
import { COACH_UNAVAILABLE, goalsSystemPrompt } from '@/content/coach';
import { useSettingsStore } from '@/stores/settings.store';
import { toDayKey } from '@/utils/dates';
import { askCoachWith, buildCoachContext } from './coach.service';

const MAX_SUGGESTIONS = 3;
const MAX_TITLE_LENGTH = 80;
const MAX_WHY_LENGTH = 160;

export type GoalSuggestion = {
  title: string;
  archetype: ArchetypeKey | null;
  /** Ce qui, dans le carnet, motive la suggestion. */
  why: string;
};

export type GoalSuggestionsResult =
  | { ok: true; suggestions: GoalSuggestion[] }
  | { ok: false; message: string };

const replySchema = z.object({
  goals: z.array(
    z.object({
      title: z.string(),
      archetype: z.string().nullish(),
      why: z.string().nullish(),
    }),
  ),
});

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** Lit la réponse du coach : titres nettoyés, archétype du profil ou rien, sans doublon. */
export function parseGoalSuggestions(
  text: string,
  profile: Profile,
  existing: string[],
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
  const system = goalsSystemPrompt(
    name,
    period,
    periodLabel,
    archetypesForProfile(profile)
      .map(a => `${a.key} (${a.name})`)
      .join(', '),
    existing,
    buildCoachContext(toDayKey(), profile),
  );
  const reply = await askCoachWith(system, [
    { role: 'user', content: 'Propose-moi des objectifs.' },
  ]);
  if (!reply.ok) return { ok: false, message: reply.message };
  const suggestions = parseGoalSuggestions(reply.text, profile, existing);
  return suggestions.length
    ? { ok: true, suggestions }
    : { ok: false, message: COACH_UNAVAILABLE };
}
