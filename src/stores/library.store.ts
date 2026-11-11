import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  allPhilosophy,
  allVerses,
  setLibraryExtras,
  type PhilosophyReading,
  type Verse,
} from '@/content/readings';

/** Hors du préfixe @psycho/db/ : la bibliothèque enrichie reste sur le téléphone. */
const STORAGE_KEY = '@psycho/library';

type LibraryState = {
  verses: Verse[];
  philosophy: PhilosophyReading[];
  /** Dernier enrichissement abouti. */
  lastRunAt: string | null;
  /** Dernière tentative, réussie ou non : évite de relancer en boucle quand le service est en panne. */
  lastTryAt: string | null;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  markTry: (at: string) => Promise<void>;
  /** Ajoute des entrées vérifiées, sans doublon d'identifiant ni de texte. Renvoie le nombre ajouté. */
  add: (
    verses: Verse[],
    philosophy: PhilosophyReading[],
    at: string,
  ) => Promise<number>;
};

const textKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function unique<T extends { id: string; text: string }>(
  known: T[],
  added: T[],
): T[] {
  const ids = new Set(known.map(item => item.id));
  const texts = new Set(known.map(item => textKey(item.text)));
  return added.filter(item => {
    const key = textKey(item.text);
    if (ids.has(item.id) || texts.has(key)) return false;
    ids.add(item.id);
    texts.add(key);
    return true;
  });
}

export const useLibraryStore = create<LibraryState>((set, get) => {
  const persist = () => {
    const { verses, philosophy, lastRunAt, lastTryAt } = get();
    setLibraryExtras(verses, philosophy);
    return AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ verses, philosophy, lastRunAt, lastTryAt }),
    );
  };

  return {
    verses: [],
    philosophy: [],
    lastRunAt: null,
    lastTryAt: null,
    isHydrated: false,

    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const stored = raw ? JSON.parse(raw) : {};
        const verses: Verse[] = stored.verses ?? [];
        const philosophy: PhilosophyReading[] = stored.philosophy ?? [];
        setLibraryExtras(verses, philosophy);
        set({
          verses,
          philosophy,
          lastRunAt: stored.lastRunAt ?? null,
          lastTryAt: stored.lastTryAt ?? null,
          isHydrated: true,
        });
      } catch {
        set({ isHydrated: true });
      }
    },

    markTry: async at => {
      set({ lastTryAt: at });
      await persist();
    },

    add: async (verses, philosophy, at) => {
      const newVerses = unique(allVerses(), verses);
      const newReadings = unique(allPhilosophy(), philosophy);
      set({
        verses: [...get().verses, ...newVerses],
        philosophy: [...get().philosophy, ...newReadings],
        lastRunAt: at,
      });
      await persist();
      return newVerses.length + newReadings.length;
    },
  };
});
