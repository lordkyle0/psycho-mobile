import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Profile } from '@/content/archetypes';

const STORAGE_KEY = '@psycho/settings';

export type ReminderTime = {
  enabled: boolean;
  hour: number;
  minute: number;
};

export type AppSettings = {
  name: string;
  profile: Profile | null;
  morning: ReminderTime;
  evening: ReminderTime;
  /** Pas de rappel pour un bilan déjà validé, et un rattrapage quand une série risque de s'arrêter. */
  smartReminders: boolean;
  /** Personne ou service à appeler en cas de détresse, proposé sous le message d'aide. */
  helpName: string;
  helpPhone: string;
  /** Le coach prépare un retour quand le bilan du soir est validé. */
  coachAfterBilan: boolean;
  /** Le coach garde quelques notes d'une conversation à l'autre, sur le téléphone. */
  coachMemory: boolean;
  /** Le coach choisit le programme du lendemain à la validation du bilan du soir. */
  coachPlansTomorrow: boolean;
  /** Une fois par jour avec le réseau, de nouveaux versets et citations vérifiés à la source. */
  libraryEnrichment: boolean;
  /** L'app demande l'empreinte ou le code du téléphone à l'ouverture. */
  appLock: boolean;
  /** Horodatage serveur de la dernière synchronisation réussie. */
  lastSyncAt: string | null;
  /** URL de la feuille synchronisée à lastSyncAt (une autre URL dans .env relance une synchro complète). */
  lastSyncTarget: string | null;
  lastSyncMessage: string | null;
};

export const DEFAULT_SETTINGS: AppSettings = {
  name: '',
  profile: null,
  morning: { enabled: true, hour: 7, minute: 0 },
  evening: { enabled: true, hour: 21, minute: 30 },
  smartReminders: true,
  helpName: '',
  helpPhone: '',
  coachAfterBilan: true,
  coachMemory: true,
  coachPlansTomorrow: true,
  libraryEnrichment: true,
  appLock: false,
  lastSyncAt: null,
  lastSyncTarget: null,
  lastSyncMessage: null,
};

const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[];

type SettingsState = AppSettings & {
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  update: (patch: Partial<AppSettings>) => Promise<void>;
};

/** Ne garde que les clés connues (ignore les anciennes, ex. syncUrl). */
function pickSettings(
  source: Partial<Record<string, unknown>>,
): Partial<AppSettings> {
  const out: Partial<Record<keyof AppSettings, unknown>> = {};
  for (const key of SETTINGS_KEYS) {
    if (key in source) out[key] = source[key];
  }
  return out as Partial<AppSettings>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  isHydrated: false,

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      const stored = raw ? pickSettings(JSON.parse(raw)) : {};
      set({ ...DEFAULT_SETTINGS, ...stored, isHydrated: true });
    } catch {
      set({ isHydrated: true });
    }
  },

  update: async patch => {
    set(patch);
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(pickSettings(get())),
    );
  },
}));
