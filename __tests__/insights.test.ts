import type { Checkin } from '@/services/journal.service';
import { buildInsights } from '@/utils/insights';

function checkin(day: number, values: Partial<Checkin>): Checkin {
  const date = `2026-10-${String(day).padStart(2, '0')}`;
  return {
    id: date,
    date,
    mood: null,
    energy: null,
    stress: null,
    sleep_hours: null,
    intention: null,
    gratitude: null,
    wins: null,
    lessons: null,
    notes: null,
    morning_done: 1,
    evening_done: 1,
    updated_at: '2026-10-31T10:00:00.000Z',
    ...values,
  };
}

const days = (from: number, count: number, values: Partial<Checkin>) =>
  Array.from({ length: count }, (_, i) => checkin(from + i, values));

describe('tendances du carnet', () => {
  it('relie le sommeil à l’humeur quand l’écart est net', () => {
    const insights = buildInsights(
      [
        ...days(1, 5, { sleep_hours: 8, mood: 4 }),
        ...days(10, 4, { sleep_hours: 5.5, mood: 2 }),
      ],
      {},
    );
    expect(insights).toHaveLength(1);
    expect(insights[0]).toMatchObject({ id: 'sleep-mood', gap: 2 });
    expect(insights[0].text).toBe(
      'Les jours où tu dors 7 h ou plus, ton humeur est à 4,0/5, contre 2,0/5 les autres jours (5 et 4 jours).',
    );
  });

  it('ne dit rien avec trop peu de jours dans un groupe', () => {
    const insights = buildInsights(
      [
        ...days(1, 6, { sleep_hours: 8, mood: 5 }),
        ...days(10, 3, { sleep_hours: 5, mood: 1 }),
      ],
      {},
    );
    expect(insights).toEqual([]);
  });

  it('ne dit rien quand l’écart est faible', () => {
    const insights = buildInsights(
      [
        ...days(1, 5, { sleep_hours: 8, mood: 3 }),
        ...days(10, 5, { sleep_hours: 5, mood: 3 }),
        checkin(20, { sleep_hours: 8, mood: 4 }),
      ],
      {},
    );
    expect(insights).toEqual([]);
  });

  it('relie les pratiques au stress, sans compter les jours sans donnée', () => {
    const checkins = [
      ...days(1, 4, { stress: 2 }),
      ...days(10, 4, { stress: 4 }),
      checkin(20, { stress: 5 }),
    ];
    const practices: Record<string, number> = {};
    days(1, 4, {}).forEach(c => (practices[c.date] = 5));
    days(10, 4, {}).forEach(c => (practices[c.date] = 1));
    const insights = buildInsights(checkins, practices);
    expect(insights.map(i => i.id)).toEqual(['practice-stress']);
    expect(insights[0].text).toContain('(4 et 4 jours)');
  });

  it('garde les trois écarts les plus forts, du plus grand au plus petit', () => {
    const checkins = [
      ...days(1, 5, { sleep_hours: 8, mood: 5, energy: 4, stress: 2 }),
      ...days(10, 5, { sleep_hours: 5, mood: 2, energy: 2, stress: 3 }),
    ];
    const practices: Record<string, number> = {};
    days(1, 5, {}).forEach(c => (practices[c.date] = 6));
    days(10, 5, {}).forEach(c => (practices[c.date] = 0));
    const insights = buildInsights(checkins, practices);
    expect(insights).toHaveLength(3);
    expect(insights.map(i => i.gap)).toEqual([3, 3, 2]);
  });
});
