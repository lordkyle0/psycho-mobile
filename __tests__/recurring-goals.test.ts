import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createGoal,
  deleteGoal,
  getGoal,
  listGoals,
  listSteps,
  rollRecurringGoals,
  updateGoal,
} from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';

const MONDAY = new Date(2026, 10, 9, 12);
const TUESDAY = new Date(2026, 10, 10, 12);
const FRIDAY = new Date(2026, 10, 13, 12);

describe('objectifs récurrents', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
  });

  it('recrée l’objectif à zéro pour la nouvelle période, une seule fois', async () => {
    const id = await createGoal('day', '2026-11-09', 'Marcher', 'guerrier');
    await updateGoal(id, { recurring: 1, status: 'done', progress: 100 });

    expect(await rollRecurringGoals(MONDAY)).toBe(0);
    expect(await rollRecurringGoals(TUESDAY)).toBe(1);
    expect(await rollRecurringGoals(TUESDAY)).toBe(0);

    const [copy] = listGoals('day', '2026-11-10');
    expect(copy).toMatchObject({
      id: `${id}:2026-11-10`,
      title: 'Marcher',
      archetype: 'guerrier',
      status: 'todo',
      progress: 0,
      recurring: 1,
      series_id: id,
    });
  });

  it('saute les jours où l’app n’a pas été ouverte', async () => {
    const id = await createGoal('day', '2026-11-09', 'Marcher');
    await updateGoal(id, { recurring: 1 });
    expect(await rollRecurringGoals(FRIDAY)).toBe(1);
    expect(listGoals('day', '2026-11-13')).toHaveLength(1);
    expect(listGoals('day', '2026-11-11')).toHaveLength(0);
  });

  it('s’arrête quand la répétition est coupée ou l’objectif supprimé', async () => {
    const stopped = await createGoal('day', '2026-11-09', 'Lire');
    await updateGoal(stopped, { recurring: 1 });
    await rollRecurringGoals(TUESDAY);
    await updateGoal(`${stopped}:2026-11-10`, { recurring: 0 });

    const removed = await createGoal('day', '2026-11-09', 'Courir');
    await updateGoal(removed, { recurring: 1 });
    await rollRecurringGoals(TUESDAY);
    await deleteGoal(`${removed}:2026-11-10`);

    expect(await rollRecurringGoals(FRIDAY)).toBe(0);
    expect(listGoals('day', '2026-11-13')).toHaveLength(0);
    // Un objectif supprimé ne revient pas.
    expect(getGoal(`${removed}:2026-11-10`)).toBeNull();
  });

  it('suit le rythme de chaque horizon', async () => {
    const weekly = await createGoal('week', '2026-W45', 'Appeler un ami');
    await updateGoal(weekly, { recurring: 1 });
    // Même semaine : rien. Semaine suivante : une copie.
    expect(await rollRecurringGoals(new Date(2026, 10, 8, 12))).toBe(0);
    expect(await rollRecurringGoals(MONDAY)).toBe(1);
    expect(listGoals('week', '2026-W46')[0].title).toBe('Appeler un ami');
  });
});

describe('étapes d’un objectif', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
  });

  it('rattache les étapes à leur objectif, dans l’ordre des périodes', async () => {
    const year = await createGoal('year', '2026', 'Courir un semi-marathon');
    const later = await createGoal('quarter', '2026-Q4', '15 km', null, year);
    const first = await createGoal('quarter', '2026-Q3', '10 km', null, year);
    await createGoal('quarter', '2026-Q4', 'Sans lien');

    expect(listSteps(year).map(g => g.id)).toEqual([first, later]);
    expect(getGoal(first)?.parent_id).toBe(year);
    await deleteGoal(first);
    expect(listSteps(year).map(g => g.id)).toEqual([later]);
  });
});
