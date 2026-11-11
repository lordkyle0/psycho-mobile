import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { nowIso } from '@/utils/dates';

/** Hors du préfixe @psycho/db/ : la mémoire du coach reste sur le téléphone. */
const STORAGE_KEY = '@psycho/coach-memory';
export const MAX_MEMORY_NOTES = 10;

type CoachMemoryState = {
  /** Ce que le coach retient d'une conversation à l'autre, en phrases courtes. */
  notes: string[];
  /** Date du dernier message déjà pris en compte : seuls les suivants servent à la prochaine mise à jour. */
  coveredUntil: string | null;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  save: (notes: string[], coveredUntil: string) => Promise<void>;
  remove: (index: number) => Promise<void>;
  /** Efface tout, sans reconstruire la mémoire à partir des anciens messages. */
  clear: () => Promise<void>;
};

export const useCoachMemoryStore = create<CoachMemoryState>((set, get) => {
  const persist = () => {
    const { notes, coveredUntil } = get();
    return AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ notes, coveredUntil }),
    );
  };

  return {
    notes: [],
    coveredUntil: null,
    isHydrated: false,

    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const stored = raw ? JSON.parse(raw) : {};
        set({
          notes: Array.isArray(stored.notes) ? stored.notes : [],
          coveredUntil: stored.coveredUntil ?? null,
          isHydrated: true,
        });
      } catch {
        set({ isHydrated: true });
      }
    },

    save: async (notes, coveredUntil) => {
      set({ notes: notes.slice(0, MAX_MEMORY_NOTES), coveredUntil });
      await persist();
    },

    remove: async index => {
      set({ notes: get().notes.filter((_, i) => i !== index) });
      await persist();
    },

    clear: async () => {
      set({ notes: [], coveredUntil: nowIso() });
      await persist();
    },
  };
});
