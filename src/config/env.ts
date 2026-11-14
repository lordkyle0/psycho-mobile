import {
  PSYCHO_COACH_MODEL,
  PSYCHO_COACH_TOKEN,
  PSYCHO_COACH_URL,
  PSYCHO_COACH_VIA_SCRIPT,
  PSYCHO_SHEETS_SYNC_TOKEN,
  PSYCHO_SHEETS_SYNC_URL,
  PSYCHO_SYNC_DEBUG,
} from '@env';
import { useAccessStore } from '@/stores/access.store';
import { isPrivateUrl } from '@/utils/private-url';

const syncUrl = (PSYCHO_SHEETS_SYNC_URL ?? '').trim();
// Le jeton du .env ne sert qu'au développement : il n'entre pas dans l'APK de production,
// où le code d'accès est saisi une fois dans Réglages et gardé dans le coffre sécurisé du téléphone.
const devSyncToken = __DEV__ ? (PSYCHO_SHEETS_SYNC_TOKEN ?? '').trim() : '';
// Le serveur local ne sert qu'au développement : son adresse et son modèle n'entrent pas dans l'APK de production.
const coachUrl = __DEV__
  ? (PSYCHO_COACH_URL ?? '').trim().replace(/\/+$/, '')
  : '';
const coachModel = __DEV__ ? (PSYCHO_COACH_MODEL ?? '').trim() : '';
const hasSyncUrl = /^https:\/\/script\.google\.com\/.+\/exec$/.test(syncUrl);
/** Une adresse publique ne compte pas comme serveur privé : le cloud passe par le script. */
const isCoachLocal = isPrivateUrl(coachUrl) && coachModel.length > 0;
const coachViaScript = PSYCHO_COACH_VIA_SCRIPT === 'true';

export const env = {
  /** URL du Web App Google Apps Script (…/exec), définie dans .env. */
  syncUrl,
  /** Une feuille est prévue pour cet APK : il ne manque éventuellement que le code d'accès. */
  hasSyncUrl,
  /** Code d'accès saisi dans Réglages (SYNC_TOKEN du script) ; en développement, à défaut, celui du .env. */
  get syncToken(): string {
    return useAccessStore.getState().token || devSyncToken;
  },
  /** La synchronisation n'est active que si l'URL et le code d'accès sont renseignés. */
  get isSyncConfigured(): boolean {
    return hasSyncUrl && this.syncToken.length > 0;
  },
  syncDebug: PSYCHO_SYNC_DEBUG != null ? PSYCHO_SYNC_DEBUG === 'true' : __DEV__,
  /** Point d'entrée de l'API compatible OpenAI du serveur privé, défini dans .env. */
  coachEndpoint: __DEV__ ? `${coachUrl}/chat/completions` : '',
  coachModel,
  coachToken: __DEV__ ? (PSYCHO_COACH_TOKEN ?? '').trim() : '',
  isCoachLocal,
  /** Le carnet et les échanges passent alors par le script, vers Claude, OpenAI puis Gemini. */
  get isCoachScript(): boolean {
    return coachViaScript && this.isSyncConfigured;
  },
  get isCoachConfigured(): boolean {
    return isCoachLocal || this.isCoachScript;
  },
};
