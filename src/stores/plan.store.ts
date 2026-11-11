import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CoachPlan, ShownPick } from '@/content/program';

/** Hors du préfixe @psycho/db/ : les programmes du coach restent sur le téléphone. */
const STORAGE_KEY = '@psycho/plans';
const MAX_KEPT = 30;
/** Assez long pour ne pas revoir un verset avant d'avoir parcouru la bibliothèque. */
const MAX_SHOWN = 400;

type PlanState = {
  plans: Record<string, CoachPlan>;
  /** Jour dont le programme reste à demander au coach, dès que le réseau revient. */
  pending: string | null;
  /** Verset et lecture affichés chaque jour : évite les répétitions et garde le choix du jour stable. */
  shown: Record<string, ShownPick>;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  save: (plan: CoachPlan) => Promise<void>;
  setPending: (date: string | null) => Promise<void>;
  markShown: (date: string, pick: ShownPick) => Promise<void>;
  /** Reprend une sauvegarde : ce que le téléphone a déjà est conservé. */
  merge: (
    plans: Record<string, CoachPlan>,
    shown: Record<string, ShownPick>,
  ) => Promise<void>;
};

const lastEntries = <T>(record: Record<string, T>, max: number) =>
  Object.fromEntries(
    Object.keys(record)
      .sort()
      .slice(-max)
      .map(key => [key, record[key]]),
  );

export const usePlanStore = create<PlanState>((set, get) => {
  const persist = () => {
    const { plans, pending, shown } = get();
    return AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ plans, pending, shown }),
    );
  };

  return {
    plans: {},
    pending: null,
    shown: {},
    isHydrated: false,

    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const stored = raw ? JSON.parse(raw) : {};
        set({
          plans: stored.plans ?? {},
          pending: stored.pending ?? null,
          shown: stored.shown ?? {},
          isHydrated: true,
        });
      } catch {
        set({ isHydrated: true });
      }
    },

    save: async plan => {
      set({
        plans: lastEntries({ ...get().plans, [plan.date]: plan }, MAX_KEPT),
      });
      await persist();
    },

    setPending: async date => {
      set({ pending: date });
      await persist();
    },

    merge: async (plans, shown) => {
      if (!get().isHydrated) await get().hydrate();
      set({
        plans: lastEntries({ ...plans, ...get().plans }, MAX_KEPT),
        shown: lastEntries({ ...shown, ...get().shown }, MAX_SHOWN),
      });
      await persist();
    },

    markShown: async (date, pick) => {
      set({ shown: lastEntries({ ...get().shown, [date]: pick }, MAX_SHOWN) });
      await persist();
    },
  };
});
