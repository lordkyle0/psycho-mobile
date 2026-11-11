import { create } from 'zustand';
import { unlock } from '@/services/secure.service';
import { useSettingsStore } from '@/stores/settings.store';

/** Au-delà de ce délai en arrière-plan, l'app redemande l'empreinte ou le code. */
export const RELOCK_AFTER_MS = 30_000;

type LockState = {
  locked: boolean;
  /** Une demande d'empreinte est affichée : elle met l'app en pause sans que l'utilisateur soit parti. */
  asking: boolean;
  leftAt: number | null;
  /** À appeler une fois les réglages chargés. */
  start: () => void;
  onBackground: () => void;
  onForeground: () => void;
  ask: () => Promise<void>;
};

export const useLockStore = create<LockState>((set, get) => ({
  locked: false,
  asking: false,
  leftAt: null,

  start: () => set({ locked: useSettingsStore.getState().appLock }),

  onBackground: () => {
    if (!get().asking && get().leftAt == null) set({ leftAt: Date.now() });
  },

  onForeground: () => {
    const { leftAt, asking } = get();
    if (asking || leftAt == null) return;
    const away = Date.now() - leftAt;
    set({ leftAt: null });
    if (useSettingsStore.getState().appLock && away >= RELOCK_AFTER_MS) {
      set({ locked: true });
    }
  },

  ask: async () => {
    if (get().asking || !get().locked) return;
    set({ asking: true });
    const result = await unlock();
    if (result === 'unavailable') {
      // Plus de verrouillage d'écran sur le téléphone : le réglage ne protège plus rien.
      await useSettingsStore.getState().update({ appLock: false });
    }
    set({ asking: false, leftAt: null, locked: result === 'refused' });
  },
}));
