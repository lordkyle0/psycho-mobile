import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveCheckin } from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';
import { buildWidgetState } from '@/services/widget.service';
import { addDays, parseDayKey, toDayKey } from '@/utils/dates';

const TODAY = '2026-11-10';
const before = (days: number) => toDayKey(addDays(parseDayKey(TODAY), -days));

describe('widget du jour', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    await hydrateDb();
  });

  it('montre l’archétype du jour et une série vide sans bilan', () => {
    const state = buildWidgetState(TODAY, 'masculin');
    expect(state).toMatchObject({
      date: TODAY,
      streak: 0,
      morningDone: false,
      eveningDone: false,
    });
    // Un emoji et un nom d'archétype, rien d'autre.
    expect(state.focus).toMatch(/^\S+ \S+/);
  });

  it('compte la série et l’état du bilan du jour', async () => {
    await saveCheckin(before(2), { evening_done: 1 });
    await saveCheckin(before(1), { morning_done: 1 });
    await saveCheckin(TODAY, { morning_done: 1 });
    expect(buildWidgetState(TODAY, 'masculin')).toMatchObject({
      streak: 3,
      morningDone: true,
      eveningDone: false,
    });
  });

  it('ne contient aucune note du carnet', async () => {
    await saveCheckin(TODAY, {
      evening_done: 1,
      notes: 'note intime',
      intention: 'intention privée',
    });
    const text = JSON.stringify(buildWidgetState(TODAY, 'integral'));
    expect(text).not.toContain('intime');
    expect(text).not.toContain('privée');
  });
});
