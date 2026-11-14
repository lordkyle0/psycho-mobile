import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  describeMeasure,
  guessMeasure,
  measureGoal,
  periodDays,
  syncGoalMeasures,
} from '@/services/goal-measure.service';
import {
  createGoal,
  getGoal,
  saveCheckin,
  setProgramItemDone,
  updateGoal,
} from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';

// Semaine 46 de 2026 : du lundi 9 au dimanche 15 novembre.
const WEEK = '2026-W46';
const THURSDAY = '2026-11-12';
const sleep = { metric: 'sleep_hours' as const, threshold: 7, days: 4 };

describe('périodes', () => {
  it('liste les jours d’une semaine ISO, d’un mois et d’un trimestre', () => {
    expect(periodDays('week', WEEK)).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
    expect(periodDays('week', '2027-W01')[0]).toBe('2027-01-04');
    expect(periodDays('month', '2026-02')).toHaveLength(28);
    expect(periodDays('quarter', '2026-Q4')).toHaveLength(92);
    expect(periodDays('day', THURSDAY)).toEqual([THURSDAY]);
  });
});

describe('mesure devinée d’après l’intitulé', () => {
  it('reconnaît « dormir 7 heures pendant 4 jours »', () => {
    expect(
      guessMeasure('Dormir 7 heures pendant 4 jours cette semaine', 'week'),
    ).toEqual(sleep);
    expect(guessMeasure('Me coucher pour 7,5 h de sommeil', 'day')).toEqual({
      metric: 'sleep_hours',
      threshold: 7.5,
      days: 1,
    });
  });

  it('prend toute la période quand le nombre de jours manque', () => {
    expect(guessMeasure('Faire mon bilan du soir', 'week')).toEqual({
      metric: 'bilan',
      threshold: null,
      days: 7,
    });
  });

  it('lit les seuils sur 5 et le nombre de pratiques', () => {
    expect(guessMeasure('Garder mon stress à 2/5 trois soirs', 'week')).toEqual(
      { metric: 'stress', threshold: 2, days: 3 },
    );
    expect(guessMeasure('Cocher 5 pratiques 3 jours', 'week')).toEqual({
      metric: 'practices',
      threshold: 5,
      days: 3,
    });
    expect(guessMeasure('Énergie à 4/5 pendant 5 jours', 'week')).toEqual({
      metric: 'energy',
      threshold: 4,
      days: 5,
    });
  });

  it('borne les valeurs et ne devine rien sans donnée du bilan', () => {
    expect(guessMeasure('Dormir 14 h pendant 20 jours', 'week')).toEqual({
      metric: 'sleep_hours',
      threshold: 10,
      days: 7,
    });
    expect(guessMeasure('Lire un psaume', 'week')).toBeNull();
    expect(guessMeasure('Appeler un ami', 'day')).toBeNull();
  });

  it('se décrit en clair', () => {
    expect(describeMeasure(sleep)).toBe('4 nuits de 7 h ou plus');
    expect(describeMeasure({ metric: 'stress', threshold: 2, days: 1 })).toBe(
      '1 jour de stress à 2/5 ou moins',
    );
  });
});

describe('suivi automatique', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
  });

  it('compte les nuits réussies de la semaine et remplit l’objectif', async () => {
    const id = await createGoal('week', WEEK, 'Dormir 7 h', null, null, sleep);
    await saveCheckin('2026-11-09', { sleep_hours: 7.5 });
    await saveCheckin('2026-11-10', { sleep_hours: 6 });
    await saveCheckin('2026-11-11', { sleep_hours: 7 });

    const goal = getGoal(id)!;
    const result = measureGoal(goal, THURSDAY)!;
    expect(result).toMatchObject({
      count: 2,
      target: 4,
      progress: 50,
      status: 'doing',
    });
    expect(result.days.map(d => d.ok)).toEqual([
      true,
      false,
      true,
      null,
      null,
      null,
      null,
    ]);
    expect(result.days.filter(d => d.future)).toHaveLength(3);

    expect(await syncGoalMeasures(THURSDAY)).toBe(1);
    expect(getGoal(id)).toMatchObject({ progress: 50, status: 'doing' });
    // Rien n'a changé : pas de nouvelle écriture.
    expect(await syncGoalMeasures(THURSDAY)).toBe(0);

    await saveCheckin('2026-11-12', { sleep_hours: 8 });
    await saveCheckin('2026-11-10', { sleep_hours: 7.5 });
    await syncGoalMeasures(THURSDAY);
    expect(getGoal(id)).toMatchObject({ progress: 100, status: 'done' });
  });

  it('suit le stress par le bas, les bilans et les pratiques', async () => {
    const stress = await createGoal('day', THURSDAY, 'Calme', null, null, {
      metric: 'stress',
      threshold: 2,
      days: 1,
    });
    const bilan = await createGoal('day', THURSDAY, 'Bilan', null, null, {
      metric: 'bilan',
      threshold: null,
      days: 1,
    });
    const practices = await createGoal(
      'day',
      THURSDAY,
      'Pratiques',
      null,
      null,
      {
        metric: 'practices',
        threshold: 2,
        days: 1,
      },
    );
    await saveCheckin(THURSDAY, { stress: 2, evening_done: 1 });
    const item = (n: number) => ({ id: `p${n}`, kind: 'corps', title: 'x' });
    await setProgramItemDone(THURSDAY, item(1), true);
    await setProgramItemDone(THURSDAY, item(2), true);

    await syncGoalMeasures(THURSDAY);
    for (const id of [stress, bilan, practices]) {
      expect(getGoal(id)?.status).toBe('done');
    }
  });

  it('laisse les objectifs abandonnés et ceux suivis à la main', async () => {
    const dropped = await createGoal('week', WEEK, 'Dormir', null, null, sleep);
    await updateGoal(dropped, { status: 'dropped' });
    const manual = await createGoal('week', WEEK, 'Lire');
    await updateGoal(manual, { progress: 30, status: 'doing' });
    await saveCheckin('2026-11-09', { sleep_hours: 9 });

    expect(await syncGoalMeasures(THURSDAY)).toBe(0);
    expect(getGoal(dropped)).toMatchObject({ status: 'dropped', progress: 0 });
    expect(getGoal(manual)).toMatchObject({ status: 'doing', progress: 30 });
  });

  it('ne demande pas plus de jours que la période n’en compte', async () => {
    const id = await createGoal('day', THURSDAY, 'Dormir', null, null, {
      ...sleep,
      days: 4,
    });
    await saveCheckin(THURSDAY, { sleep_hours: 8 });
    expect(measureGoal(getGoal(id)!, THURSDAY)).toMatchObject({
      target: 1,
      status: 'done',
    });
  });
});
