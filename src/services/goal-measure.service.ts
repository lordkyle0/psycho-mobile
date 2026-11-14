import type { Checkin, Goal, GoalStatus } from './journal.service';
import {
  listCheckins,
  listGoalsWithMeasure,
  programCompletion,
  updateGoal,
} from './journal.service';
import { subscribe as subscribeDb } from './local-db.service';
import { addDays, periodKey, toDayKey, type Period } from '@/utils/dates';

/** Ce que l'app sait compter seule, à partir des bilans et des pratiques cochées. */
export type MeasureMetric =
  | 'sleep_hours'
  | 'mood'
  | 'energy'
  | 'stress'
  | 'bilan'
  | 'practices';

export type GoalMeasure = {
  metric: MeasureMetric;
  /** Seuil du jour : 7 (h de sommeil), 4 (/5), 4 (pratiques). Sans objet pour le bilan. */
  threshold: number | null;
  /** Nombre de jours de la période où le seuil doit être atteint. */
  days: number;
};

type MetricInfo = {
  emoji: string;
  label: string;
  /** « au moins » ou « au plus » le seuil. */
  direction: 'min' | 'max' | null;
  min: number;
  max: number;
  step: number;
  fallback: number;
  /** Ce que compte un jour réussi, au pluriel : « nuits de 7 h ou plus ». */
  plural: (threshold: number) => string;
  singular: (threshold: number) => string;
};

const decimal = (value: number) =>
  Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');

export const MEASURE_METRICS: Record<MeasureMetric, MetricInfo> = {
  sleep_hours: {
    emoji: '😴',
    label: 'Sommeil',
    direction: 'min',
    min: 4,
    max: 10,
    step: 0.5,
    fallback: 7,
    plural: t => `nuits de ${decimal(t)} h ou plus`,
    singular: t => `nuit de ${decimal(t)} h ou plus`,
  },
  mood: {
    emoji: '😊',
    label: 'Humeur',
    direction: 'min',
    min: 1,
    max: 5,
    step: 1,
    fallback: 4,
    plural: t => `jours d'humeur à ${t}/5 ou plus`,
    singular: t => `jour d'humeur à ${t}/5 ou plus`,
  },
  energy: {
    emoji: '⚡',
    label: 'Énergie',
    direction: 'min',
    min: 1,
    max: 5,
    step: 1,
    fallback: 4,
    plural: t => `jours d'énergie à ${t}/5 ou plus`,
    singular: t => `jour d'énergie à ${t}/5 ou plus`,
  },
  stress: {
    emoji: '🌪️',
    label: 'Stress',
    direction: 'max',
    min: 1,
    max: 5,
    step: 1,
    fallback: 2,
    plural: t => `jours de stress à ${t}/5 ou moins`,
    singular: t => `jour de stress à ${t}/5 ou moins`,
  },
  bilan: {
    emoji: '🌙',
    label: 'Bilan du soir',
    direction: null,
    min: 0,
    max: 0,
    step: 0,
    fallback: 0,
    plural: () => 'bilans du soir validés',
    singular: () => 'bilan du soir validé',
  },
  practices: {
    emoji: '✅',
    label: 'Pratiques',
    direction: 'min',
    min: 1,
    max: 6,
    step: 1,
    fallback: 4,
    plural: t => `jours avec ${t} pratiques ou plus`,
    singular: t => `jour avec ${t} pratiques ou plus`,
  },
};

export const MEASURE_METRIC_KEYS = Object.keys(
  MEASURE_METRICS,
) as MeasureMetric[];

export function isMeasureMetric(value: unknown): value is MeasureMetric {
  return typeof value === 'string' && value in MEASURE_METRICS;
}

// ---------- Périodes ----------

/** Tous les jours d'une période, à partir de sa clé (2026-W46, 2026-11, 2026-Q4…). */
export function periodDays(period: Period, key: string): string[] {
  let from: Date;
  let to: Date;
  if (period === 'day') {
    return [key];
  } else if (period === 'week') {
    const [, year, week] = key.match(/^(\d{4})-W(\d{2})$/) ?? [];
    // Le 4 janvier est toujours dans la semaine 1 de l'année ISO.
    const jan4 = new Date(Number(year), 0, 4, 12);
    const monday = addDays(jan4, -((jan4.getDay() + 6) % 7));
    from = addDays(monday, (Number(week) - 1) * 7);
    to = addDays(from, 6);
  } else if (period === 'month') {
    const [year, month] = key.split('-').map(Number);
    from = new Date(year, month - 1, 1, 12);
    to = new Date(year, month, 0, 12);
  } else if (period === 'quarter') {
    const [, year, quarter] = key.match(/^(\d{4})-Q(\d)$/) ?? [];
    from = new Date(Number(year), (Number(quarter) - 1) * 3, 1, 12);
    to = new Date(Number(year), Number(quarter) * 3, 0, 12);
  } else {
    from = new Date(Number(key), 0, 1, 12);
    to = new Date(Number(key), 11, 31, 12);
  }
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(toDayKey(d));
  return days;
}

// ---------- Mesure ----------

export function measureOf(goal: Goal): GoalMeasure | null {
  if (!isMeasureMetric(goal.metric)) return null;
  return {
    metric: goal.metric,
    threshold: goal.threshold,
    days: Math.max(1, goal.target_days ?? 1),
  };
}

export function describeMeasure(measure: GoalMeasure): string {
  const info = MEASURE_METRICS[measure.metric];
  const threshold = measure.threshold ?? info.fallback;
  return `${measure.days} ${
    measure.days > 1 ? info.plural(threshold) : info.singular(threshold)
  }`;
}

/** Réussite d'un jour : true, false, ou null quand le bilan ne dit rien. */
function dayResult(
  measure: GoalMeasure,
  checkin: Checkin | undefined,
  practices: number | undefined,
): boolean | null {
  const info = MEASURE_METRICS[measure.metric];
  const threshold = measure.threshold ?? info.fallback;
  if (measure.metric === 'bilan')
    return checkin ? !!checkin.evening_done : null;
  if (measure.metric === 'practices') {
    return practices == null ? null : practices >= threshold;
  }
  const value = checkin?.[measure.metric];
  if (value == null) return null;
  return info.direction === 'max' ? value <= threshold : value >= threshold;
}

export type MeasureDay = { date: string; ok: boolean | null; future: boolean };

export type MeasureResult = {
  measure: GoalMeasure;
  count: number;
  target: number;
  days: MeasureDay[];
  progress: number;
  status: GoalStatus;
};

/** Compte les jours réussis de la période, d'après les bilans déjà saisis. */
export function measureGoal(
  goal: Goal,
  today: string = toDayKey(),
): MeasureResult | null {
  const measure = measureOf(goal);
  if (!measure) return null;
  const all = periodDays(goal.period, goal.period_key);
  const from = all[0];
  const to = all[all.length - 1];
  const checkins = new Map(listCheckins(from, to).map(c => [c.date, c]));
  const practices = programCompletion(from, to);
  const days = all.map(date => ({
    date,
    future: date > today,
    ok:
      date > today
        ? null
        : dayResult(measure, checkins.get(date), practices[date]),
  }));
  const target = Math.min(measure.days, all.length);
  const count = days.filter(d => d.ok).length;
  return {
    measure,
    count,
    target,
    days,
    progress: Math.min(100, Math.round((count / target) * 100)),
    status: count >= target ? 'done' : count > 0 ? 'doing' : 'todo',
  };
}

/** Met à jour la progression des objectifs suivis automatiquement. Un objectif abandonné n'est pas touché. */
export async function syncGoalMeasures(
  today: string = toDayKey(),
): Promise<number> {
  let changed = 0;
  for (const goal of listGoalsWithMeasure()) {
    if (goal.status === 'dropped') continue;
    const result = measureGoal(goal, today);
    if (!result) continue;
    if (result.progress === goal.progress && result.status === goal.status) {
      continue;
    }
    await updateGoal(goal.id, {
      progress: result.progress,
      status: result.status,
    });
    changed++;
  }
  return changed;
}

/** Recalcule après chaque bilan ou synchronisation. Le second passage ne change plus rien : pas de boucle. */
export function startGoalMeasureMonitoring(): () => void {
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    syncGoalMeasures().catch(e => {
      if (__DEV__) console.warn('Suivi des objectifs', e);
    });
  };
  run();
  const unsubscribe = subscribeDb(() => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(run, 800);
  });
  return () => {
    unsubscribe();
    if (debounce) clearTimeout(debounce);
  };
}

// ---------- Mesure devinée d'après l'intitulé ----------

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
};

const number = (text: string | undefined) =>
  text == null ? null : Number(text.replace(',', '.'));

const clamp = (info: MetricInfo, value: number | null) => {
  if (value == null || !Number.isFinite(value)) return info.fallback;
  return Math.min(info.max, Math.max(info.min, value));
};

/**
 * Reconnaît un objectif que les bilans permettent de suivre : « Dormir 7 h pendant 4 jours » donne
 * 4 nuits de 7 h ou plus. null quand l'intitulé ne parle d'aucune donnée du bilan.
 */
export function guessMeasure(
  title: string,
  period: Period,
): GoalMeasure | null {
  const text = fold(title);
  let metric: MeasureMetric | null = null;
  let threshold: number | null = null;

  if (/\b(dorm|sommeil|couch|nuits? de)/.test(text)) {
    metric = 'sleep_hours';
    threshold = number(text.match(/(\d+(?:[.,]\d+)?)\s*(?:h\b|heures?)/)?.[1]);
  } else if (/stress|serein|calme/.test(text)) {
    metric = 'stress';
    threshold = number(text.match(/(\d)\s*\/\s*5/)?.[1]);
  } else if (/humeur/.test(text)) {
    metric = 'mood';
    threshold = number(text.match(/(\d)\s*\/\s*5/)?.[1]);
  } else if (/energie/.test(text)) {
    metric = 'energy';
    threshold = number(text.match(/(\d)\s*\/\s*5/)?.[1]);
  } else if (/\bbilan/.test(text)) {
    metric = 'bilan';
  } else if (/pratiques/.test(text)) {
    metric = 'practices';
    threshold = number(text.match(/(\d)\s*pratiques/)?.[1]);
  }
  if (!metric) return null;

  const info = MEASURE_METRICS[metric];
  const total = periodDays(period, periodKey(period, new Date())).length;
  const countWord = text.match(
    /(\d+|une?|deux|trois|quatre|cinq|six|sept)\s*(?:jours?|nuits?|fois|soirs?|soirees?)\b/,
  )?.[1];
  const counted =
    countWord == null ? null : NUMBER_WORDS[countWord] ?? number(countWord);
  const days =
    period === 'day' ? 1 : Math.min(total, Math.max(1, counted ?? total));
  return {
    metric,
    threshold: metric === 'bilan' ? null : clamp(info, threshold),
    days,
  };
}

/** Bornes et pas d'un réglage, pour les boutons − et +. */
export function stepThreshold(measure: GoalMeasure, delta: 1 | -1): number {
  const info = MEASURE_METRICS[measure.metric];
  return clamp(info, (measure.threshold ?? info.fallback) + delta * info.step);
}
