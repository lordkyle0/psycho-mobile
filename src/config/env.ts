import {
  PSYCHO_COACH_MODEL,
  PSYCHO_COACH_TOKEN,
  PSYCHO_COACH_URL,
  PSYCHO_COACH_VIA_SCRIPT,
  PSYCHO_SHEETS_SYNC_TOKEN,
  PSYCHO_SHEETS_SYNC_URL,
  PSYCHO_SYNC_DEBUG,
} from '@env';
import { isPrivateUrl } from '@/utils/private-url';

const syncUrl = (PSYCHO_SHEETS_SYNC_URL ?? '').trim();
const syncToken = (PSYCHO_SHEETS_SYNC_TOKEN ?? '').trim();
// Le serveur local ne sert qu'au développement : son adresse et son modèle n'entrent pas dans l'APK de production.
const coachUrl = __DEV__
  ? (PSYCHO_COACH_URL ?? '').trim().replace(/\/+$/, '')
  : '';
const coachModel = __DEV__ ? (PSYCHO_COACH_MODEL ?? '').trim() : '';
const isSyncConfigured =
  /^https:\/\/script\.google\.com\/.+\/exec$/.test(syncUrl) &&
  syncToken.length > 0;
/** Une adresse publique ne compte pas comme serveur privé : le cloud passe par le script. */
const isCoachLocal = isPrivateUrl(coachUrl) && coachModel.length > 0;
const isCoachScript = PSYCHO_COACH_VIA_SCRIPT === 'true' && isSyncConfigured;

export const env = {
  /** URL du Web App Google Apps Script (…/exec), définie dans .env. */
  syncUrl,
  /** Jeton SYNC_TOKEN du script, défini dans .env. */
  syncToken,
  /** La synchronisation n'est active que si l'URL et le jeton sont renseignés. */
  isSyncConfigured,
  syncDebug: PSYCHO_SYNC_DEBUG != null ? PSYCHO_SYNC_DEBUG === 'true' : __DEV__,
  /** Point d'entrée de l'API compatible OpenAI du serveur privé, défini dans .env. */
  coachEndpoint: __DEV__ ? `${coachUrl}/chat/completions` : '',
  coachModel,
  coachToken: __DEV__ ? (PSYCHO_COACH_TOKEN ?? '').trim() : '',
  isCoachLocal,
  /** Le carnet et les échanges passent alors par le script, vers Claude puis Gemini. */
  isCoachScript,
  isCoachConfigured: isCoachLocal || isCoachScript,
} as const;
