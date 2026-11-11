import * as Keychain from 'react-native-keychain';
import { disableLock, enableLock } from '@/services/secure.service';
import { RELOCK_AFTER_MS, useLockStore } from '@/stores/lock.store';
import { useSettingsStore } from '@/stores/settings.store';

const getPassword = Keychain.getGenericPassword as jest.Mock;
const hasPasscode = Keychain.isPasscodeAuthAvailable as jest.Mock;
const biometry = Keychain.getSupportedBiometryType as jest.Mock;

describe('verrou du carnet', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await disableLock();
    await useSettingsStore.getState().update({ appLock: false });
    useLockStore.setState({ locked: false, asking: false, leftAt: null });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function turnOn() {
    expect(await enableLock()).toBe(true);
    await useSettingsStore.getState().update({ appLock: true });
    useLockStore.getState().start();
  }

  it("reste ouvert quand le réglage n'est pas activé", () => {
    useLockStore.getState().start();
    expect(useLockStore.getState().locked).toBe(false);
  });

  it("verrouille à l'ouverture et s'ouvre avec l'empreinte", async () => {
    await turnOn();
    expect(useLockStore.getState().locked).toBe(true);
    await useLockStore.getState().ask();
    expect(useLockStore.getState().locked).toBe(false);
  });

  it("reste verrouillé si l'empreinte est refusée ou annulée", async () => {
    await turnOn();
    getPassword.mockRejectedValueOnce(new Error('annulé'));
    await useLockStore.getState().ask();
    expect(useLockStore.getState().locked).toBe(true);
    expect(useSettingsStore.getState().appLock).toBe(true);
  });

  it('reverrouille après 30 secondes en arrière-plan, pas avant', async () => {
    await turnOn();
    await useLockStore.getState().ask();

    useLockStore.getState().onBackground();
    jest.advanceTimersByTime(RELOCK_AFTER_MS - 1000);
    useLockStore.getState().onForeground();
    expect(useLockStore.getState().locked).toBe(false);

    useLockStore.getState().onBackground();
    jest.advanceTimersByTime(RELOCK_AFTER_MS);
    useLockStore.getState().onForeground();
    expect(useLockStore.getState().locked).toBe(true);
  });

  it("ne compte pas la demande d'empreinte comme une sortie de l'app", async () => {
    await turnOn();
    useLockStore.setState({ asking: true });
    useLockStore.getState().onBackground();
    expect(useLockStore.getState().leftAt).toBeNull();
  });

  it("se désactive si le téléphone n'a plus de verrouillage d'écran", async () => {
    await turnOn();
    hasPasscode.mockResolvedValueOnce(false);
    biometry.mockResolvedValueOnce(null);
    await useLockStore.getState().ask();
    expect(useLockStore.getState().locked).toBe(false);
    expect(useSettingsStore.getState().appLock).toBe(false);
  });
});
