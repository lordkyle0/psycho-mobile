import { AppState } from 'react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { z } from 'zod';
import { env } from '@/config/env';
import { archetypesForProfile, type Profile } from '@/content/archetypes';
import { PLAN_REQUEST, planSystemPrompt } from '@/content/coach';
import { ARCHETYPE_EXERCISES } from '@/content/exercises';
import { resolvePlan, type CoachPlan } from '@/content/program';
import { allPhilosophy, allVerses } from '@/content/readings';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import { addDays, formatLongDate, parseDayKey, toDayKey } from '@/utils/dates';
import { askCoachWith, buildCoachContext } from './coach.service';
import { maybeEnrichLibrary } from './enrichment.service';

/** En dessous, le coach reçoit toute la bibliothèque, même déjà vue. */
const MIN_FRESH = 10;

const MAX_NOTE_LENGTH = 220;
const EXCERPT_LENGTH = 70;

const replySchema = z.object({
  focus: z.string(),
  verse: z.string(),
  philo: z.string(),
  exercise: z.string().nullish(),
  note: z.string(),
});

function excerpt(text: string): string {
  return text.length > EXCERPT_LENGTH
    ? `${text.slice(0, EXCERPT_LENGTH)}…`
    : text;
}

/** Bibliothèque limitée aux archétypes du profil, avec des extraits pour guider le choix. */
export function buildLibrary(
  profile: Profile,
  avoid: Set<string> = new Set(),
): string {
  const archetypes = archetypesForProfile(profile);
  const keys: string[] = archetypes.map(a => a.key);
  const fits = (list: string[]) => list.some(k => keys.includes(k));
  // Ce qui a déjà été montré est retiré, tant qu'il reste assez de choix neufs.
  const fresh = <T extends { id: string; archetypes: string[] }>(
    items: T[],
  ) => {
    const forProfile = items.filter(item => fits(item.archetypes));
    const unseen = forProfile.filter(item => !avoid.has(item.id));
    return unseen.length >= MIN_FRESH ? unseen : forProfile;
  };
  return [
    'Archétypes (id : nom) :',
    ...archetypes.map(a => `- ${a.key} : ${a.name}`),
    '',
    'Versets (id | référence | thèmes | archétypes | début) :',
    ...fresh(allVerses()).map(
      v =>
        `- ${v.id} | ${v.ref} | ${v.themes.join(', ')} | ${v.archetypes.join(
          ', ',
        )} | ${excerpt(v.text)}`,
    ),
    '',
    'Lectures (id | auteur | thèmes | archétypes | début) :',
    ...fresh(allPhilosophy()).map(
      p =>
        `- ${p.id} | ${p.author} | ${p.themes.join(', ')} | ${p.archetypes.join(
          ', ',
        )} | ${excerpt(p.text)}`,
    ),
    '',
    'Exercices (archétype | id | titre) :',
    ...archetypes.flatMap(a =>
      ARCHETYPE_EXERCISES[a.key].map(e => `- ${a.key} | ${e.id} | ${e.title}`),
    ),
  ].join('\n');
}

/** Lit la réponse du coach ; rejette tout identifiant absent de la bibliothèque. */
export function parsePlan(
  text: string,
  date: string,
  profile: Profile,
): CoachPlan | null {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return null;
  const { focus, verse, philo, exercise, note } = parsed.data;
  const plan: CoachPlan = {
    date,
    focus: focus as CoachPlan['focus'],
    verseId: verse,
    philoId: philo,
    exerciseId: exercise ?? undefined,
    note: note.replace(/\*\*/g, '').trim().slice(0, MAX_NOTE_LENGTH),
  };
  return resolvePlan(plan, profile) ? plan : null;
}

/** Demande au coach le programme d'un jour, à partir du carnet d'aujourd'hui. */
export async function requestPlan(date: string): Promise<boolean> {
  const { name, profile: stored } = useSettingsStore.getState();
  const profile = stored ?? 'integral';
  const system = planSystemPrompt(
    name,
    formatLongDate(parseDayKey(date)),
    buildCoachContext(toDayKey(), profile),
    buildLibrary(
      profile,
      new Set(
        Object.values(usePlanStore.getState().shown).flatMap(pick => [
          pick.verseId,
          pick.philoId,
        ]),
      ),
    ),
  );
  const reply = await askCoachWith(system, [
    { role: 'user', content: PLAN_REQUEST },
  ]);
  if (!reply.ok) return false;
  const plan = parsePlan(reply.text, date, profile);
  if (!plan) {
    if (__DEV__) console.warn('Programme du coach illisible');
    return false;
  }
  await usePlanStore.getState().save(plan);
  return true;
}

let running = false;

async function ensurePlan(date: string): Promise<void> {
  const store = usePlanStore.getState();
  if (!store.isHydrated) await store.hydrate();
  if (running || usePlanStore.getState().plans[date]) return;
  if (
    !env.isCoachConfigured ||
    !useSettingsStore.getState().coachPlansTomorrow
  ) {
    return;
  }
  running = true;
  try {
    await usePlanStore.getState().setPending(date);
    if (await requestPlan(date)) await usePlanStore.getState().setPending(null);
  } finally {
    running = false;
  }
}

/** À la validation du bilan du soir : prépare le programme du lendemain. */
export function planTomorrow(): Promise<void> {
  return ensurePlan(toDayKey(addDays(new Date(), 1)));
}

/** Reprend une demande restée en attente, tant que le jour visé n'est pas passé. */
export async function retryPendingPlan(): Promise<void> {
  const store = usePlanStore.getState();
  if (!store.isHydrated) await store.hydrate();
  const { pending } = usePlanStore.getState();
  if (!pending) return;
  if (pending < toDayKey()) {
    await usePlanStore.getState().setPending(null);
    return;
  }
  await ensurePlan(pending);
}

function isOnline(state: NetInfoState): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}

/** Relance la demande en attente au retour du réseau ou de l'app au premier plan. */
export function startPlanMonitoring(): () => void {
  const unsubNet = NetInfo.addEventListener(state => {
    if (!isOnline(state)) return;
    retryPendingPlan();
    maybeEnrichLibrary();
  });
  const appSub = AppState.addEventListener('change', s => {
    if (s !== 'active') return;
    retryPendingPlan();
    maybeEnrichLibrary();
  });
  return () => {
    unsubNet();
    appSub.remove();
  };
}
