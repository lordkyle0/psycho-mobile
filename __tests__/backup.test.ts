import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildBackup, restoreBackup } from '@/services/backup.service';
import {
  countDirty,
  getRow,
  hydrateDb,
  softDelete,
  upsert,
} from '@/services/local-db.service';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';

type Checkin = { id: string; mood: number; notes: string | null };

const message = (id: string, at: string): CoachMessage => ({
  id,
  role: 'assistant',
  content: `message ${id}`,
  at,
});

/** Simule une réinstallation : stockage vide, base et stores rechargés. */
async function wipePhone() {
  await AsyncStorage.clear();
  await hydrateDb();
  useCoachStore.setState({ messages: [], isHydrated: true });
  usePlanStore.setState({ plans: {}, shown: {}, isHydrated: true });
}

describe('sauvegarde et restauration', () => {
  beforeEach(wipePhone);

  it('reprend le carnet, la conversation et les réglages après une réinstallation', async () => {
    await upsert('checkins', '2026-11-10', { date: '2026-11-10', mood: 4 });
    await upsert('goals', 'g1', { period: 'day', title: 'Marcher' });
    await upsert('goals', 'g2', { period: 'day', title: 'Supprimé' });
    await softDelete('goals', 'g2');
    useCoachStore.setState({
      messages: [message('a', '2026-11-10T08:00:00.000Z')],
    });
    await useSettingsStore
      .getState()
      .update({ name: 'Test', profile: 'integral' });
    const file = JSON.stringify(buildBackup());

    await wipePhone();
    expect(getRow('checkins', '2026-11-10')).toBeNull();

    const result = await restoreBackup(file);
    expect(result).toMatchObject({ ok: true, rows: 3, messages: 1 });
    expect(result.ok && result.settings).toMatchObject({
      name: 'Test',
      profile: 'integral',
    });
    expect(getRow<Checkin>('checkins', '2026-11-10')?.mood).toBe(4);
    // La suppression est reprise elle aussi : l'objectif supprimé ne revient pas.
    expect(getRow('goals', 'g2')).toBeNull();
    expect(useCoachStore.getState().messages).toHaveLength(1);
    // Les lignes reprises doivent repartir vers la feuille.
    expect(countDirty()).toBe(3);
  });

  it('ne reprend rien une seconde fois', async () => {
    await upsert('checkins', '2026-11-10', { date: '2026-11-10', mood: 4 });
    useCoachStore.setState({
      messages: [message('a', '2026-11-10T08:00:00.000Z')],
    });
    const file = JSON.stringify(buildBackup());
    expect(await restoreBackup(file)).toMatchObject({
      ok: true,
      rows: 0,
      messages: 0,
    });
  });

  it('garde la version la plus récente du téléphone', async () => {
    await upsert('checkins', '2026-11-10', { date: '2026-11-10', mood: 5 });
    const old = {
      app: 'psycho-mobile',
      format: 1,
      exported_at: '2020-01-01T00:00:00.000Z',
      tables: {
        checkins: [
          {
            id: '2026-11-10',
            updated_at: '2020-01-01T00:00:00.000Z',
            deleted: 0,
            date: '2026-11-10',
            mood: 1,
          },
        ],
      },
    };
    expect(await restoreBackup(JSON.stringify(old))).toMatchObject({
      ok: true,
      rows: 0,
    });
    expect(getRow<Checkin>('checkins', '2026-11-10')?.mood).toBe(5);
  });

  it('classe les messages repris par date', async () => {
    useCoachStore.setState({
      messages: [message('b', '2026-11-10T09:00:00.000Z')],
    });
    const file = JSON.stringify({
      app: 'psycho-mobile',
      format: 1,
      exported_at: '2026-11-10T10:00:00.000Z',
      coach: [message('a', '2026-11-10T08:00:00.000Z')],
    });
    await restoreBackup(file);
    expect(useCoachStore.getState().messages.map(m => m.id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('refuse un fichier qui ne vient pas de l’application', async () => {
    for (const file of ['pas du json', '{"app":"autre","format":1}', '[]']) {
      expect(await restoreBackup(file)).toMatchObject({ ok: false });
    }
    expect(countDirty()).toBe(0);
  });
});
