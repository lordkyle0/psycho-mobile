declare module '@env' {
  /** URL du Web App Google Apps Script (…/exec) qui synchronise la feuille */
  export const PSYCHO_SHEETS_SYNC_URL: string | undefined;
  /** Jeton partagé, identique à la propriété SYNC_TOKEN du script */
  export const PSYCHO_SHEETS_SYNC_TOKEN: string | undefined;
  /** true = logs détaillés de la synchronisation (défaut: __DEV__) */
  export const PSYCHO_SYNC_DEBUG: string | undefined;
  /** API compatible OpenAI du serveur privé du coach (…/v1) */
  export const PSYCHO_COACH_URL: string | undefined;
  /** Identifiant du modèle servi par ce serveur */
  export const PSYCHO_COACH_MODEL: string | undefined;
  /** Jeton du serveur, facultatif */
  export const PSYCHO_COACH_TOKEN: string | undefined;
  /** true = le coach passe par le script Google, qui garde les clés Claude, OpenAI et Gemini */
  export const PSYCHO_COACH_VIA_SCRIPT: string | undefined;
}
