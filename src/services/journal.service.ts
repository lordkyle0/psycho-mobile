import type { ArchetypeKey } from '@/content/archetypes';
import type { GoalMeasure } from './goal-measure.service';
import {
  addDays,
  nowIso,
  parseDayKey,
  PERIOD_LABELS,
  periodKey as currentPeriodKey,
  toDayKey,
  type Period,
} from '@/utils/dates';
import { uuid } from '@/utils/uuid';
import {
  dumpRows,
  getRow,
  listRows,
  softDelete,
  upsert,
  type Row,
} from './local-db.service';

// ---------- Bilan quotidien ----------

export interface Checkin {
  id: string;
  date: string;
  mood: number | null;
  energy: number | null;
  stress: number | null;
  sleep_hours: number | null;
  intention: string | null;
  gratitude: string | null;
  wins: string | null;
  lessons: string | null;
  notes: string | null;
  morning_done: number | null;
  evening_done: number | null;
  updated_at: string;
}

export type CheckinInput = Partial<Omit<Checkin, 'id' | 'date' | 'updated_at'>>;

export function getCheckin(date: string): Checkin | null {
  return getRow<Checkin>('checkins', date);
}

export function saveCheckin(date: string, values: CheckinInput): Promise<void> {
  return upsert('checkins', date, { date, ...values });
}

export function listCheckins(from: string, to: string): Checkin[] {
  return listRows<Checkin>(
    'checkins',
    c => c.date >= from && c.date <= to,
  ).sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- Archétypes ----------

export interface ArchetypeScore {
  plenitude: number | null;
  /** Ombre par excès (pôle actif). */
  shadow_active: number | null;
  /** Ombre par manque (pôle passif). */
  shadow_passive: number | null;
}

interface ScoreRow extends ArchetypeScore {
  date: string;
  archetype: ArchetypeKey;
}

export function getArchetypeScores(
  date: string,
): Partial<Record<ArchetypeKey, ArchetypeScore>> {
  const out: Partial<Record<ArchetypeKey, ArchetypeScore>> = {};
  for (const r of listRows<ScoreRow>(
    'archetype_scores',
    s => s.date === date,
  )) {
    out[r.archetype] = {
      plenitude: r.plenitude,
      shadow_active: r.shadow_active,
      shadow_passive: r.shadow_passive,
    };
  }
  return out;
}

export function saveArchetypeScore(
  date: string,
  archetype: ArchetypeKey,
  score: Partial<ArchetypeScore>,
): Promise<void> {
  return upsert('archetype_scores', `${date}:${archetype}`, {
    date,
    archetype,
    ...score,
  });
}

export interface ArchetypeAverage extends ArchetypeScore {
  archetype: ArchetypeKey;
  days: number;
}

export function mean(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v != null);
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

export function archetypeAverages(
  from: string,
  to: string,
): ArchetypeAverage[] {
  const groups = new Map<ArchetypeKey, ScoreRow[]>();
  for (const r of listRows<ScoreRow>(
    'archetype_scores',
    s => s.date >= from && s.date <= to,
  )) {
    groups.set(r.archetype, [...(groups.get(r.archetype) ?? []), r]);
  }
  return [...groups.entries()].map(([archetype, rows]) => ({
    archetype,
    plenitude: mean(rows.map(r => r.plenitude)),
    shadow_active: mean(rows.map(r => r.shadow_active)),
    shadow_passive: mean(rows.map(r => r.shadow_passive)),
    days: rows.length,
  }));
}

/** Notes quotidiennes d'un archétype sur la période. */
export function archetypeHistory(
  archetype: ArchetypeKey,
  from: string,
  to: string,
): Array<{ date: string } & ArchetypeScore> {
  return listRows<ScoreRow>(
    'archetype_scores',
    s => s.archetype === archetype && s.date >= from && s.date <= to,
  )
    .map(({ date, plenitude, shadow_active, shadow_passive }) => ({
      date,
      plenitude,
      shadow_active,
      shadow_passive,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Plénitude moyenne des N derniers jours (aujourd'hui exclu), pour choisir l'archétype à travailler. */
export function recentPlenitude(
  days: number,
  today: string,
): Partial<Record<ArchetypeKey, number>> {
  const to = toDayKey(addDays(parseDayKey(today), -1));
  const from = toDayKey(addDays(parseDayKey(today), -days));
  const out: Partial<Record<ArchetypeKey, number>> = {};
  for (const r of archetypeAverages(from, to)) {
    if (r.plenitude != null) out[r.archetype] = r.plenitude;
  }
  return out;
}

// ---------- Programme du jour ----------

interface LogRow {
  date: string;
  item_id: string;
  done: number;
}

export function getProgramLog(date: string): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const r of listRows<LogRow>('program_log', l => l.date === date)) {
    out[r.item_id] = r.done === 1;
  }
  return out;
}

export function setProgramItemDone(
  date: string,
  item: { id: string; kind: string; title: string },
  done: boolean,
): Promise<void> {
  return upsert('program_log', `${date}:${item.id}`, {
    date,
    item_id: item.id,
    kind: item.kind,
    title: item.title,
    done: done ? 1 : 0,
  });
}

/** Nombre de pratiques cochées par jour sur la période : { '2026-10-31': 4 }. */
export function programCompletion(
  from: string,
  to: string,
): Record<string, number> {
  const byDay: Record<string, number> = {};
  for (const r of listRows<LogRow>(
    'program_log',
    l => l.date >= from && l.date <= to,
  )) {
    byDay[r.date] = (byDay[r.date] ?? 0) + (r.done === 1 ? 1 : 0);
  }
  return byDay;
}

// ---------- Objectifs ----------

export type GoalStatus = 'todo' | 'doing' | 'done' | 'dropped';

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  todo: 'À faire',
  doing: 'En cours',
  done: 'Atteint',
  dropped: 'Abandonné',
};

const STATUS_ORDER: Record<GoalStatus, number> = {
  doing: 0,
  todo: 1,
  done: 2,
  dropped: 3,
};

export interface Goal {
  id: string;
  period: Period;
  period_key: string;
  title: string;
  notes: string | null;
  status: GoalStatus;
  progress: number;
  archetype: ArchetypeKey | null;
  created_at: string;
  updated_at: string;
  /** 1 : recréé à zéro à chaque nouvelle période. */
  recurring: number | null;
  /** Identifiant du premier objectif de la série, partagé par ses copies. */
  series_id: string | null;
  /** Objectif d'un horizon plus long dont celui-ci est une étape. */
  parent_id: string | null;
  /** Suivi automatique d'après les bilans (voir goal-measure.service) ; null : suivi à la main. */
  metric: string | null;
  threshold: number | null;
  target_days: number | null;
}

/** Valeurs des colonnes de suivi automatique ; null retire le suivi. */
export function measureColumns(measure: GoalMeasure | null) {
  return {
    metric: measure?.metric ?? null,
    threshold: measure?.threshold ?? null,
    target_days: measure?.days ?? null,
  };
}

export function listGoalsWithMeasure(): Goal[] {
  return listRows<Goal>('goals', g => !!g.metric);
}

/** Horizon juste en dessous, pour découper un objectif en étapes. */
export const STEP_PERIOD: Partial<Record<Period, Period>> = {
  year: 'quarter',
  quarter: 'month',
  month: 'week',
  week: 'day',
};

export function listGoals(period: Period, periodKey: string): Goal[] {
  return listRows<Goal>(
    'goals',
    g => g.period === period && g.period_key === periodKey,
  ).sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.created_at.localeCompare(b.created_at),
  );
}

export function getGoal(id: string): Goal | null {
  return getRow<Goal>('goals', id);
}

export async function createGoal(
  period: Period,
  periodKey: string,
  title: string,
  archetype: ArchetypeKey | null = null,
  parentId: string | null = null,
  measure: GoalMeasure | null = null,
): Promise<string> {
  const id = uuid();
  await upsert('goals', id, {
    period,
    period_key: periodKey,
    title,
    notes: '',
    status: 'todo',
    progress: 0,
    archetype,
    created_at: nowIso(),
    parent_id: parentId,
    ...measureColumns(measure),
  });
  return id;
}

export function updateGoal(
  id: string,
  values: Partial<
    Pick<
      Goal,
      | 'title'
      | 'notes'
      | 'status'
      | 'progress'
      | 'archetype'
      | 'recurring'
      | 'metric'
      | 'threshold'
      | 'target_days'
    >
  >,
): Promise<void> {
  return upsert('goals', id, values);
}

/** Étapes d'un objectif, de la plus ancienne période à la plus récente. */
export function listSteps(parentId: string): Goal[] {
  return listRows<Goal>('goals', g => g.parent_id === parentId).sort(
    (a, b) =>
      a.period_key.localeCompare(b.period_key) ||
      a.created_at.localeCompare(b.created_at),
  );
}

/**
 * Recrée pour la période en cours les objectifs qui se répètent. La série suit sa dernière occurrence :
 * la supprimer ou y couper la répétition arrête la série. L'identifiant de la copie est le même sur tous
 * les téléphones, pour que la synchronisation ne crée pas de doublon.
 */
export async function rollRecurringGoals(now = new Date()): Promise<number> {
  const latest = new Map<string, Row>();
  for (const row of dumpRows('goals')) {
    const series = row.series_id ? String(row.series_id) : row.id;
    const known = latest.get(series);
    if (!known || String(row.period_key) > String(known.period_key)) {
      latest.set(series, row);
    }
  }
  let created = 0;
  for (const [series, row] of latest) {
    if (row.deleted || !row.recurring) continue;
    const period = row.period as Period;
    const key = currentPeriodKey(period, now);
    if (String(row.period_key) >= key) continue;
    await upsert('goals', `${series}:${key}`, {
      period,
      period_key: key,
      title: row.title,
      notes: '',
      status: 'todo',
      progress: 0,
      archetype: row.archetype,
      created_at: nowIso(),
      recurring: 1,
      series_id: series,
      parent_id: row.parent_id ?? null,
      metric: row.metric ?? null,
      threshold: row.threshold ?? null,
      target_days: row.target_days ?? null,
    });
    created++;
  }
  return created;
}

export function deleteGoal(id: string): Promise<void> {
  return softDelete('goals', id);
}

export function goalStats(): Partial<
  Record<Period, { total: number; done: number }>
> {
  const out: Partial<Record<Period, { total: number; done: number }>> = {};
  for (const g of listRows<Goal>('goals')) {
    const s = (out[g.period] ??= { total: 0, done: 0 });
    s.total++;
    if (g.status === 'done') s.done++;
  }
  return out;
}

// ---------- Bilans de période (notes) ----------

export interface Review {
  rating: number | null;
  note: string | null;
}

export function getReview(period: Period, periodKey: string): Review | null {
  return getRow<Review>('reviews', `${period}:${periodKey}`);
}

export function saveReview(
  period: Period,
  periodKey: string,
  values: Partial<Review>,
): Promise<void> {
  return upsert('reviews', `${period}:${periodKey}`, {
    period,
    period_key: periodKey,
    ...values,
  });
}

// ---------- Recherche ----------

export type SearchHit = {
  key: string;
  kind: 'checkin' | 'goal' | 'review';
  /** Champ ou horizon où le texte a été trouvé : « Notes », « Objectif · Semaine »… */
  label: string;
  excerpt: string;
  /** Jour du bilan, pour l'ouvrir. */
  date?: string;
  goalId?: string;
  /** Clé de période d'un objectif ou d'une note de période. */
  periodKey?: string;
};

const MIN_QUERY_LENGTH = 2;
const EXCERPT_AROUND = 45;

const CHECKIN_TEXT_FIELDS = [
  ['intention', 'Intention'],
  ['gratitude', 'Gratitude'],
  ['wins', 'Victoires'],
  ['lessons', 'Leçons'],
  ['notes', 'Notes'],
] as const;

/** Sans accents ni majuscules, à longueur égale : les positions restent celles du texte d'origine. */
const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function excerptAround(text: string, query: string): string | null {
  const clean = text.replace(/\s+/g, ' ').trim().normalize('NFC');
  const at = fold(clean).indexOf(query);
  if (at < 0) return null;
  // Le texte plié garde un caractère par lettre accentuée : la position vaut pour le texte d'origine.
  const start = Math.max(0, at - EXCERPT_AROUND);
  const end = Math.min(clean.length, at + query.length + EXCERPT_AROUND);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${
    end < clean.length ? '…' : ''
  }`;
}

/** Cherche un mot dans les bilans, les objectifs et les notes de période : objectifs, puis bilans récents. */
export function searchJournal(text: string, limit = 40): SearchHit[] {
  const query = fold(text.trim());
  if (query.length < MIN_QUERY_LENGTH) return [];
  const hits: SearchHit[] = [];

  const goals = listRows<Goal>('goals').sort((a, b) =>
    b.period_key.localeCompare(a.period_key),
  );
  for (const goal of goals) {
    const excerpt =
      excerptAround(goal.title, query) ??
      excerptAround(goal.notes ?? '', query);
    if (!excerpt) continue;
    hits.push({
      key: `goal:${goal.id}`,
      kind: 'goal',
      label: `Objectif · ${PERIOD_LABELS[goal.period]}`,
      excerpt,
      goalId: goal.id,
      periodKey: goal.period_key,
    });
  }

  const checkins = listRows<Checkin>('checkins').sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  for (const checkin of checkins) {
    for (const [field, label] of CHECKIN_TEXT_FIELDS) {
      const excerpt = excerptAround(checkin[field] ?? '', query);
      if (!excerpt) continue;
      hits.push({
        key: `checkin:${checkin.date}:${field}`,
        kind: 'checkin',
        label,
        excerpt,
        date: checkin.date,
      });
    }
  }

  const reviews = listRows<Review & { period: Period; period_key: string }>(
    'reviews',
  ).sort((a, b) => b.period_key.localeCompare(a.period_key));
  for (const review of reviews) {
    const excerpt = excerptAround(review.note ?? '', query);
    if (!excerpt) continue;
    hits.push({
      key: `review:${review.period}:${review.period_key}`,
      kind: 'review',
      label: `Notes de période · ${PERIOD_LABELS[review.period]}`,
      excerpt,
      periodKey: review.period_key,
    });
  }
  return hits.slice(0, limit);
}

// ---------- Régularité ----------

/** Jours consécutifs (jusqu'à aujourd'hui ou hier) avec un bilan validé. */
export function currentStreak(today: string): number {
  const dates = new Set(
    listRows<Checkin>(
      'checkins',
      c => !!(c.morning_done || c.evening_done),
    ).map(c => c.date),
  );
  let cursor = parseDayKey(today);
  if (!dates.has(today)) cursor = addDays(cursor, -1);
  let streak = 0;
  while (dates.has(toDayKey(cursor))) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
