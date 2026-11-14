import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  bilanRequest,
  INTERRUPTED_REPLY,
  needsCrisisNotice,
  weekRequest,
} from '@/content/coach';
import { askCoach } from '@/services/coach.service';
import type { CoachProvider } from '@/services/coach.service';
import {
  formatLongDate,
  nowIso,
  parseDayKey,
  periodKey,
  periodTitle,
} from '@/utils/dates';
import { uuid } from '@/utils/uuid';

/** Hors du préfixe @psycho/db/ : la conversation n'est jamais synchronisée vers Google Sheets. */
const STORAGE_KEY = '@psycho/coach';
const MAX_KEPT = 1000;

export type CoachMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  at: string;
  /** Fournisseur de la réponse, si le script fournit cette information. */
  provider?: CoachProvider;
  /** Affiche le message d'aide fixe sous ce message. */
  crisis?: boolean;
  /** Réponse pas encore vue : compte dans le badge du bouton flottant. */
  unread?: boolean;
  /** Demande envoyée par l'app à la validation de ce bilan, pas écrite par la personne. */
  bilanDate?: string;
  /** Demande de synthèse de cette semaine ISO (2026-W45) : une seule par semaine. */
  weekKey?: string;
};

type CoachState = {
  messages: CoachMessage[];
  isHydrated: boolean;
  isThinking: boolean;
  isOpen: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  send: (text: string) => Promise<void>;
  retry: () => Promise<void>;
  clear: () => Promise<void>;
  /** Ajoute les messages d'une sauvegarde absents du téléphone. Renvoie le nombre ajouté. */
  merge: (restored: CoachMessage[]) => Promise<number>;
  /** Marque l'écran ouvert ou fermé : l'ouvrir vaut lecture. */
  setOpen: (open: boolean) => void;
  /** Prépare un retour en arrière-plan, une seule fois par bilan. */
  reactToBilan: (date: string, crisis: boolean) => Promise<void>;
  /** Demande la synthèse d'une semaine. Renvoie false si elle n'a pas pu être préparée. */
  reviewWeek: (weekKey: string, weekTitle: string) => Promise<boolean>;
};

/** Synthèse du coach pour cette semaine : la réponse qui suit la demande. */
export function weekReviewOf(
  messages: CoachMessage[],
  weekKey: string,
): CoachMessage | undefined {
  const index = messages.findIndex(m => m.weekKey === weekKey);
  const next = index >= 0 ? messages[index + 1] : undefined;
  return next?.role === 'assistant' ? next : undefined;
}

export const selectUnread = (state: CoachState) =>
  state.messages.filter(m => m.unread).length;

export const useCoachStore = create<CoachState>((set, get) => {
  const save = (messages: CoachMessage[]) =>
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(messages));

  const append = async (message: CoachMessage) => {
    const messages = [...get().messages, message].slice(-MAX_KEPT);
    set({ messages });
    await save(messages);
  };

  const reply = async () => {
    set({ isThinking: true, error: null });
    const result = await askCoach(
      get().messages.map(({ role, content }) => ({ role, content })),
    );
    if (result.ok) {
      await append({
        id: uuid(),
        role: 'assistant',
        content: result.text,
        at: nowIso(),
        provider: result.provider,
        unread: get().isOpen ? undefined : true,
      });
    }
    set({ isThinking: false, error: result.ok ? null : result.message });
    return result.ok;
  };

  /** Demande préparée par l'app : facultative, une panne ne laisse rien dans la conversation. */
  const askInBackground = async (request: CoachMessage) => {
    await append(request);
    if (await reply()) return true;
    const kept = get().messages.filter(m => m.id !== request.id);
    set({ messages: kept, error: null });
    await save(kept);
    return false;
  };

  return {
    messages: [],
    isHydrated: false,
    isThinking: false,
    isOpen: false,
    error: null,

    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const messages: CoachMessage[] = raw ? JSON.parse(raw) : [];
        // Une question sans réponse : l'app a été fermée pendant que le coach réfléchissait.
        const interrupted = messages[messages.length - 1]?.role === 'user';
        set({
          messages,
          isHydrated: true,
          error: interrupted ? INTERRUPTED_REPLY : null,
        });
      } catch {
        set({ isHydrated: true });
      }
    },

    send: async text => {
      const content = text.trim();
      if (!content || get().isThinking) return;
      await append({
        id: uuid(),
        role: 'user',
        content,
        at: nowIso(),
        crisis: needsCrisisNotice(content) || undefined,
      });
      await reply();
    },

    retry: async () => {
      if (!get().isThinking) await reply();
    },

    clear: async () => {
      set({ messages: [], error: null });
      await AsyncStorage.removeItem(STORAGE_KEY);
    },

    merge: async restored => {
      if (!get().isHydrated) await get().hydrate();
      const known = new Set(get().messages.map(m => m.id));
      const added = restored
        .filter(m => !known.has(m.id))
        .map(m => ({ ...m, unread: undefined }));
      if (added.length === 0) return 0;
      const messages = [...get().messages, ...added]
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-MAX_KEPT);
      set({ messages });
      await save(messages);
      return added.length;
    },

    setOpen: open => {
      set({ isOpen: open });
      if (!open || selectUnread(get()) === 0) return;
      const messages = get().messages.map(m =>
        m.unread ? { ...m, unread: undefined } : m,
      );
      set({ messages });
      save(messages);
    },

    reactToBilan: async (date, crisis) => {
      if (!get().isHydrated) await get().hydrate();
      const { messages, isThinking } = get();
      if (isThinking || messages.some(m => m.bilanDate === date)) return;
      const day = parseDayKey(date);
      const weekKey = periodKey('week', day);
      // Le dimanche, le retour du soir devient la synthèse de la semaine.
      const closesWeek =
        day.getDay() === 0 && !messages.some(m => m.weekKey === weekKey);
      await askInBackground({
        id: uuid(),
        role: 'user',
        content: closesWeek
          ? weekRequest(periodTitle('week', day))
          : bilanRequest(formatLongDate(day)),
        at: nowIso(),
        crisis: crisis || undefined,
        bilanDate: date,
        weekKey: closesWeek ? weekKey : undefined,
      });
    },

    reviewWeek: async (weekKey, weekTitle) => {
      if (!get().isHydrated) await get().hydrate();
      const { messages, isThinking } = get();
      if (isThinking) return false;
      if (messages.some(m => m.weekKey === weekKey)) return true;
      return askInBackground({
        id: uuid(),
        role: 'user',
        content: weekRequest(weekTitle),
        at: nowIso(),
        weekKey,
      });
    },
  };
});
