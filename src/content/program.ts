import {
  archetypesForProfile,
  type Archetype,
  type ArchetypeKey,
  type Profile,
} from './archetypes';
import { ARCHETYPE_EXERCISES, BODY, BREATHING, EVENING } from './exercises';
import {
  allPhilosophy,
  allVerses,
  biblePlan,
  type BiblePlan,
  type PhilosophyReading,
  type Verse,
} from './readings';
import { dayOfYear, parseDayKey } from '@/utils/dates';

export type ProgramKind =
  | 'respiration'
  | 'bible'
  | 'philo'
  | 'archetype'
  | 'corps'
  | 'soir';
export type Moment = 'matin' | 'journee' | 'soir';

export interface ProgramItem {
  id: string;
  kind: ProgramKind;
  moment: Moment;
  title: string;
  detail: string;
  minutes?: number;
}

export interface DailyProgram {
  date: string;
  focus: Archetype;
  focusReason: string;
  verse: Verse;
  bible: BiblePlan;
  philosophy: PhilosophyReading;
  items: ProgramItem[];
}

export const MOMENT_LABELS: Record<Moment, string> = {
  matin: '🌅 Matin',
  journee: '☀️ Journée',
  soir: '🌙 Soir',
};

const pick = <T>(list: T[], seed: number): T =>
  list[((seed % list.length) + list.length) % list.length];

function chooseFocus(
  archetypes: Archetype[],
  doy: number,
  recent: Partial<Record<ArchetypeKey, number>>,
): { focus: Archetype; reason: string } {
  const rated = archetypes.filter(a => recent[a.key] != null);
  // Un jour sur deux : on travaille l'archétype le plus faible des 7 derniers jours.
  if (doy % 2 === 0 && rated.length > 0) {
    const unrated = archetypes.filter(a => recent[a.key] == null);
    if (unrated.length > 0) {
      return {
        focus: pick(unrated, doy),
        reason: "Archétype non évalué récemment : à explorer aujourd'hui.",
      };
    }
    const weakest = [...rated].sort(
      (a, b) => (recent[a.key] ?? 0) - (recent[b.key] ?? 0),
    )[0];
    return {
      focus: weakest,
      reason: `Plénitude moyenne la plus basse sur 7 jours (${(
        recent[weakest.key] ?? 0
      ).toFixed(1)}/5).`,
    };
  }
  return {
    focus: pick(archetypes, doy),
    reason: 'Rotation quotidienne des archétypes de ton profil.',
  };
}

/** Verset et lecture affichés un jour donné. */
export type ShownPick = { verseId: string; philoId: string };

/**
 * Pas de répétition tant que la bibliothèque n'est pas épuisée : d'abord un élément jamais montré
 * lié à l'archétype, puis n'importe quel élément jamais montré, et seulement ensuite une reprise.
 */
function pickFresh<T extends { id: string; archetypes: ArchetypeKey[] }>(
  list: T[],
  focus: ArchetypeKey,
  used: Set<string>,
  seed: number,
): T {
  const matching = (items: T[]) =>
    items.filter(item => item.archetypes.includes(focus));
  const fresh = list.filter(item => !used.has(item.id));
  const pool = [matching(fresh), fresh, matching(list), list].find(
    items => items.length > 0,
  );
  return pick(pool ?? list, seed);
}

/** Choix du coach pour un jour, fait uniquement parmi les identifiants de la bibliothèque. */
export interface CoachPlan {
  date: string;
  focus: ArchetypeKey;
  verseId: string;
  philoId: string;
  exerciseId?: string;
  /** Une phrase adressée à la personne, qui explique le choix. */
  note: string;
}

/** Applique un choix du coach s'il reste valable : identifiants connus et archétype du profil. */
export function resolvePlan(plan: CoachPlan, profile: Profile) {
  const focus = archetypesForProfile(profile).find(a => a.key === plan.focus);
  const verse = allVerses().find(v => v.id === plan.verseId);
  const philosophy = allPhilosophy().find(p => p.id === plan.philoId);
  if (!focus || !verse || !philosophy || !plan.note.trim()) return null;
  const exercise = ARCHETYPE_EXERCISES[focus.key].find(
    e => e.id === plan.exerciseId,
  );
  return { focus, verse, philosophy, exercise };
}

export function buildProgram(
  date: string,
  profile: Profile,
  recent: Partial<Record<ArchetypeKey, number>> = {},
  plan?: CoachPlan | null,
  shown: Record<string, ShownPick> = {},
): DailyProgram {
  const d = parseDayKey(date);
  const doy = dayOfYear(d);
  const seed = doy + d.getFullYear() * 7;
  const planned =
    plan && plan.date === date ? resolvePlan(plan, profile) : null;
  const { focus, reason } = planned
    ? { focus: planned.focus, reason: `Choisi par le coach : ${plan!.note}` }
    : chooseFocus(archetypesForProfile(profile), doy, recent);

  // Sans choix du coach (hors connexion compris), le calcul habituel s'applique : jamais de vide.
  const verses = allVerses();
  const readings = allPhilosophy();
  const kept = shown[date];
  const earlier = Object.keys(shown).filter(day => day < date);
  const usedVerses = new Set(earlier.map(day => shown[day].verseId));
  const usedReadings = new Set(earlier.map(day => shown[day].philoId));
  const verse =
    planned?.verse ??
    verses.find(v => v.id === kept?.verseId) ??
    pickFresh(verses, focus.key, usedVerses, seed);
  const philosophy =
    planned?.philosophy ??
    readings.find(p => p.id === kept?.philoId) ??
    pickFresh(readings, focus.key, usedReadings, seed);
  const bible = biblePlan(d.getDate(), doy);

  const breathing = pick(BREATHING, seed);
  const archetypeEx =
    planned?.exercise ?? pick(ARCHETYPE_EXERCISES[focus.key], seed);
  const body = pick(BODY, seed + 3);
  const evening = pick(EVENING, seed);

  const items: ProgramItem[] = [
    {
      id: breathing.id,
      kind: 'respiration',
      moment: 'matin',
      title: breathing.title,
      detail: breathing.instructions,
      minutes: breathing.minutes,
    },
    {
      id: 'bible',
      kind: 'bible',
      moment: 'matin',
      title: 'Lecture biblique',
      detail: `${bible.proverbs} · ${bible.psalm} · ${bible.gospel}`,
      minutes: 15,
    },
    {
      id: 'philo',
      kind: 'philo',
      moment: 'matin',
      title: `Lecture philosophique — ${philosophy.author}`,
      detail: `${philosophy.source}. ${philosophy.reflection}`,
      minutes: 10,
    },
    {
      id: archetypeEx.id,
      kind: 'archetype',
      moment: 'journee',
      title: `${focus.emoji} ${archetypeEx.title}`,
      detail: archetypeEx.instructions,
      minutes: archetypeEx.minutes,
    },
    {
      id: body.id,
      kind: 'corps',
      moment: 'journee',
      title: body.title,
      detail: body.instructions,
      minutes: body.minutes,
    },
    {
      id: evening.id,
      kind: 'soir',
      moment: 'soir',
      title: evening.title,
      detail: evening.instructions,
      minutes: evening.minutes,
    },
  ];

  return { date, focus, focusReason: reason, verse, bible, philosophy, items };
}
