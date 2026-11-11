import type { Checkin } from '@/services/journal.service';

export type Insight = {
  id: string;
  emoji: string;
  text: string;
  /** Écart entre les deux moyennes, en points sur 5. */
  gap: number;
};

/** En dessous, une moyenne ne veut rien dire. */
const MIN_DAYS = 4;
/** Écart minimal, en points sur 5, pour parler de tendance. */
const MIN_GAP = 0.4;
const MAX_INSIGHTS = 3;

type Metric = 'mood' | 'energy' | 'stress';

const METRIC_LABELS: Record<Metric, string> = {
  mood: 'ton humeur',
  energy: 'ton énergie',
  stress: 'ton stress',
};

type Comparison = {
  id: string;
  emoji: string;
  /** « Les jours où tu … » */
  when: string;
  metric: Metric;
  /** null : la donnée manque ce jour-là, il ne compte dans aucun groupe. */
  test: (checkin: Checkin, practices: number | undefined) => boolean | null;
};

const sleptWell = (c: Checkin) =>
  c.sleep_hours == null ? null : c.sleep_hours >= 7;
const practised = (_: Checkin, practices: number | undefined) =>
  practices == null ? null : practices >= 4;

const COMPARISONS: Comparison[] = [
  {
    id: 'sleep-mood',
    emoji: '😴',
    when: 'dors 7 h ou plus',
    metric: 'mood',
    test: sleptWell,
  },
  {
    id: 'sleep-energy',
    emoji: '⚡',
    when: 'dors 7 h ou plus',
    metric: 'energy',
    test: sleptWell,
  },
  {
    id: 'sleep-stress',
    emoji: '🌪️',
    when: 'dors 7 h ou plus',
    metric: 'stress',
    test: sleptWell,
  },
  {
    id: 'practice-mood',
    emoji: '✅',
    when: 'fais au moins 4 pratiques',
    metric: 'mood',
    test: practised,
  },
  {
    id: 'practice-stress',
    emoji: '🧘',
    when: 'fais au moins 4 pratiques',
    metric: 'stress',
    test: practised,
  },
];

const average = (values: number[]) =>
  Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;

const french = (value: number) => value.toFixed(1).replace('.', ',');

/**
 * Compare les jours selon le sommeil et les pratiques. Ce sont des coïncidences observées dans le carnet,
 * pas des causes : l'écran doit le dire.
 */
export function buildInsights(
  checkins: Checkin[],
  practicesByDay: Record<string, number>,
): Insight[] {
  const insights: Insight[] = [];
  for (const comparison of COMPARISONS) {
    const yes: number[] = [];
    const no: number[] = [];
    for (const checkin of checkins) {
      const value = checkin[comparison.metric];
      const group = comparison.test(checkin, practicesByDay[checkin.date]);
      if (value == null || group == null) continue;
      (group ? yes : no).push(value);
    }
    if (yes.length < MIN_DAYS || no.length < MIN_DAYS) continue;
    const withIt = average(yes);
    const without = average(no);
    const gap = Math.round(Math.abs(withIt - without) * 10) / 10;
    if (gap < MIN_GAP) continue;
    insights.push({
      id: comparison.id,
      emoji: comparison.emoji,
      gap,
      text: `Les jours où tu ${comparison.when}, ${
        METRIC_LABELS[comparison.metric]
      } est à ${french(withIt)}/5, contre ${french(
        without,
      )}/5 les autres jours (${yes.length} et ${no.length} jours).`,
    });
  }
  return insights.sort((a, b) => b.gap - a.gap).slice(0, MAX_INSIGHTS);
}
