import { env } from '@/config/env';
import { buildBackup } from '@/services/backup.service';
import { useAccessStore } from '@/stores/access.store';

jest.mock('@env', () => ({
  PSYCHO_SHEETS_SYNC_URL: 'https://script.google.com/macros/s/test/exec',
  PSYCHO_SHEETS_SYNC_TOKEN: '',
  PSYCHO_COACH_VIA_SCRIPT: 'true',
}));

describe("code d'accès de la feuille", () => {
  beforeEach(() => useAccessStore.getState().setToken(''));

  it('laisse la synchronisation et le coach éteints sans code', () => {
    expect(env.hasSyncUrl).toBe(true);
    expect(env.isSyncConfigured).toBe(false);
    expect(env.isCoachConfigured).toBe(false);
  });

  it('active la synchronisation et le coach dès que le code est saisi', async () => {
    await useAccessStore.getState().setToken('  code-secret  ');
    expect(env.syncToken).toBe('code-secret');
    expect(env.isSyncConfigured).toBe(true);
    expect(env.isCoachScript).toBe(true);
    expect(env.isCoachConfigured).toBe(true);
  });

  it('retrouve le code au démarrage suivant', async () => {
    await useAccessStore.getState().setToken('code-secret');
    useAccessStore.setState({ token: '', isHydrated: false });
    await useAccessStore.getState().hydrate();
    expect(useAccessStore.getState().token).toBe('code-secret');
  });

  it('retire le code', async () => {
    await useAccessStore.getState().setToken('code-secret');
    await useAccessStore.getState().setToken('');
    useAccessStore.setState({ token: 'reste en mémoire' });
    await useAccessStore.getState().hydrate();
    expect(env.isSyncConfigured).toBe(false);
  });

  it("n'écrit jamais le code dans le fichier de sauvegarde", async () => {
    await useAccessStore.getState().setToken('code-secret');
    expect(JSON.stringify(buildBackup())).not.toContain('code-secret');
  });
});
