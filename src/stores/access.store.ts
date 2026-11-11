import { create } from 'zustand';
import { clearSecret, readSecret, saveSecret } from '@/services/secure.service';

const TOKEN_SERVICE = 'psycho-mobile-sync-token';

type AccessState = {
  /** Code d'accès de la feuille, saisi une fois et gardé dans le coffre sécurisé du téléphone. */
  token: string;
  isHydrated: boolean;
  hydrate: () => Promise<void>;
  /** Une valeur vide retire le code. */
  setToken: (token: string) => Promise<void>;
};

export const useAccessStore = create<AccessState>(set => ({
  token: '',
  isHydrated: false,

  hydrate: async () => {
    const token = (await readSecret(TOKEN_SERVICE)) ?? '';
    set({ token, isHydrated: true });
  },

  setToken: async value => {
    const token = value.trim();
    if (token) await saveSecret(TOKEN_SERVICE, token);
    else await clearSecret(TOKEN_SERVICE);
    set({ token });
  },
}));
