import { env } from '@/config/env';
import { useAccessStore } from '@/stores/access.store';

/** Configuration lue dans un écran : il se redessine quand le code d'accès est saisi ou retiré. */
export function useEnv() {
  useAccessStore(s => s.token);
  return env;
}
