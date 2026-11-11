/* eslint-env jest */

// AsyncStorage en mémoire : permet de tester la base locale et la fusion de synchronisation.
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  const api = {
    setItem: jest.fn(async (k, v) => {
      store.set(k, v);
    }),
    getItem: jest.fn(k => Promise.resolve(store.has(k) ? store.get(k) : null)),
    removeItem: jest.fn(async k => {
      store.delete(k);
    }),
    getAllKeys: jest.fn(() => Promise.resolve([...store.keys()])),
    getMany: jest.fn(keys =>
      Promise.resolve(
        Object.fromEntries(
          keys.map(k => [k, store.has(k) ? store.get(k) : null]),
        ),
      ),
    ),
    clear: jest.fn(async () => {
      store.clear();
    }),
  };
  return { __esModule: true, default: api, ...api };
});

jest.mock('react-native-keychain', () => {
  const secrets = new Map();
  return {
    setGenericPassword: jest.fn(async (username, password, options) => {
      secrets.set(options?.service, { username, password });
      return { service: options?.service, storage: 'test' };
    }),
    getGenericPassword: jest.fn(
      async options => secrets.get(options?.service) ?? false,
    ),
    resetGenericPassword: jest.fn(async options =>
      secrets.delete(options?.service),
    ),
    isPasscodeAuthAvailable: jest.fn(async () => true),
    getSupportedBiometryType: jest.fn(async () => 'Fingerprint'),
    ACCESSIBLE: {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WhenUnlockedThisDeviceOnly',
    },
    ACCESS_CONTROL: {
      BIOMETRY_ANY_OR_DEVICE_PASSCODE: 'BiometryAnyOrDevicePasscode',
    },
  };
});

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(() =>
      Promise.resolve({ isConnected: true, isInternetReachable: true }),
    ),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

// Les écrans sont testés sans SafeAreaProvider : seul le calcul des marges est simulé.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('react-native-notify-kit', () =>
  require('react-native-notify-kit/jest-mock'),
);
