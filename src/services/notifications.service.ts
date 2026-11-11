import notifee, {
  AndroidImportance,
  AuthorizationStatus,
  EventType,
  RepeatFrequency,
  TriggerType,
  type Event,
} from 'react-native-notify-kit';
import { AppState, Platform } from 'react-native';
import { openTab } from '@/navigation/navigation-ref';
import type { MainTabParamList } from '@/navigation/types';
import {
  useSettingsStore,
  type AppSettings,
  type ReminderTime,
} from '@/stores/settings.store';
import { toDayKey } from '@/utils/dates';
import { currentStreak, getCheckin } from './journal.service';
import { subscribe as subscribeDb } from './local-db.service';

const CHANNEL_ID = 'rituels';
const MORNING_ID = 'psycho-morning';
const EVENING_ID = 'psycho-evening';
const CATCHUP_ID = 'psycho-catchup';
/** Le rattrapage suit le rappel du soir, sans dépasser 23 h 30. */
const CATCHUP_DELAY_MIN = 90;
const CATCHUP_LATEST_MIN = 23 * 60 + 30;
/** Une série d'un seul jour ne justifie pas un rappel de plus. */
const CATCHUP_MIN_STREAK = 2;

function tabFromEvent(event: Event): keyof MainTabParamList | null {
  const tab = event.detail.notification?.data?.tab;
  return tab === 'Today' || tab === 'Checkin' ? tab : null;
}

/** Ouvre l'onglet ciblé quand l'utilisateur touche un rappel. À appeler au démarrage. */
export function setupNotificationHandlers(): () => void {
  notifee
    .getInitialNotification()
    .then(initial => {
      const tab = initial?.notification.data?.tab;
      if (tab === 'Today' || tab === 'Checkin') openTab(tab);
    })
    .catch(() => undefined);

  return notifee.onForegroundEvent(event => {
    if (event.type !== EventType.PRESS) return;
    const tab = tabFromEvent(event);
    if (tab) openTab(tab);
  });
}

/** Rien à faire en arrière-plan : l'ouverture est gérée par getInitialNotification. */
export async function handleBackgroundEvent(_event: Event): Promise<void> {}

async function ensurePermission(): Promise<boolean> {
  const settings = await notifee.requestPermission();
  return (
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
  );
}

/** Prochaine occurrence de hh:mm : aujourd'hui si encore à venir et pas à sauter, sinon demain. */
export function nextOccurrence(
  time: ReminderTime,
  now = new Date(),
  skipToday = false,
): number {
  const next = new Date(now);
  next.setHours(time.hour, time.minute, 0, 0);
  if (skipToday || next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime();
}

export type DayState = {
  morningDone: boolean;
  eveningDone: boolean;
  /** Jours consécutifs avec un bilan, jusqu'à aujourd'hui ou hier. */
  streak: number;
};

export type ReminderPlan = {
  morningAt: number | null;
  eveningAt: number | null;
  /** Rappel unique quand une série risque de s'arrêter à minuit. */
  catchUpAt: number | null;
};

type ReminderSettings = Pick<
  AppSettings,
  'morning' | 'evening' | 'smartReminders'
>;

function catchUpTime(
  evening: ReminderTime,
  day: DayState,
  now: Date,
): number | null {
  if (!evening.enabled || day.streak < CATCHUP_MIN_STREAK) return null;
  const eveningMin = evening.hour * 60 + evening.minute;
  const minutes = Math.min(eveningMin + CATCHUP_DELAY_MIN, CATCHUP_LATEST_MIN);
  if (minutes <= eveningMin) return null;
  const at = new Date(now);
  at.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  if (day.morningDone || day.eveningDone) {
    // Aujourd'hui compte déjà dans la série : le risque est pour demain.
    at.setDate(at.getDate() + 1);
  } else if (at.getTime() <= now.getTime()) {
    return null;
  }
  return at.getTime();
}

/** Quand sonner, d'après ce qui est déjà fait aujourd'hui. */
export function planReminders(
  settings: ReminderSettings,
  day: DayState,
  now = new Date(),
): ReminderPlan {
  const smart = settings.smartReminders;
  const { morning, evening } = settings;
  return {
    morningAt: morning.enabled
      ? nextOccurrence(morning, now, smart && day.morningDone)
      : null,
    eveningAt: evening.enabled
      ? nextOccurrence(evening, now, smart && day.eveningDone)
      : null,
    catchUpAt: smart ? catchUpTime(evening, day, now) : null,
  };
}

async function setTrigger(
  id: string,
  timestamp: number | null,
  title: string,
  body: string,
  tab: keyof MainTabParamList,
  daily: boolean,
) {
  await notifee.cancelTriggerNotification(id);
  if (timestamp == null) return;
  await notifee.createTriggerNotification(
    {
      id,
      title,
      body,
      data: { tab },
      android: {
        channelId: CHANNEL_ID,
        smallIcon: 'ic_stat_psycho',
        pressAction: { id: 'default' },
      },
    },
    {
      type: TriggerType.TIMESTAMP,
      timestamp,
      ...(daily ? { repeatFrequency: RepeatFrequency.DAILY } : {}),
      alarmManager: { allowWhileIdle: true },
    },
  );
}

function todayState(): DayState {
  const today = toDayKey();
  const checkin = getCheckin(today);
  return {
    morningDone: !!checkin?.morning_done,
    eveningDone: !!checkin?.evening_done,
    streak: currentStreak(today),
  };
}

async function applyPlan(name: string, plan: ReminderPlan) {
  if (Platform.OS === 'android') {
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: 'Rituels du matin et du soir',
      importance: AndroidImportance.HIGH,
      vibration: true,
    });
  }
  const hello = name ? `, ${name}` : '';
  await setTrigger(
    MORNING_ID,
    plan.morningAt,
    `🌅 Bonjour${hello}`,
    "Ton programme t'attend : respiration, lectures biblique et philosophique, archétype du jour.",
    'Today',
    true,
  );
  await setTrigger(
    EVENING_ID,
    plan.eveningAt,
    '🌙 Bilan du soir',
    '5 minutes pour faire le point : humeur, archétypes, gratitude et leçons de la journée.',
    'Checkin',
    true,
  );
  await setTrigger(
    CATCHUP_ID,
    plan.catchUpAt,
    '⏳ Ta série s’arrête à minuit',
    'Il reste un peu de temps pour ton bilan du jour. Deux minutes suffisent.',
    'Checkin',
    false,
  );
}

/** Dernier état programmé : évite de reprogrammer les alarmes à chaque écriture du carnet. */
let lastSignature = '';

/** (Re)programme les rappels natifs du matin et du soir. Retourne false si la permission est refusée. */
export async function scheduleReminders(
  settings: Pick<AppSettings, 'morning' | 'evening' | 'name'>,
): Promise<boolean> {
  const wantsAny = settings.morning.enabled || settings.evening.enabled;
  if (wantsAny && !(await ensurePermission())) return false;
  const { smartReminders } = useSettingsStore.getState();
  lastSignature = '';
  await applyPlan(
    settings.name,
    planReminders({ ...settings, smartReminders }, todayState()),
  );
  return true;
}

/**
 * Ajuste les rappels à ce qui est déjà fait : pas de rappel pour un bilan validé, et un rattrapage quand
 * une série risque de s'arrêter. Ne demande jamais la permission : sans elle, rien n'est programmé.
 */
export async function refreshReminders(): Promise<void> {
  const settings = useSettingsStore.getState();
  if (!settings.profile) return;
  const day = todayState();
  const signature = JSON.stringify([
    toDayKey(),
    day,
    settings.morning,
    settings.evening,
    settings.smartReminders,
    settings.name,
  ]);
  if (signature === lastSignature) return;
  try {
    const { authorizationStatus } = await notifee.getNotificationSettings();
    if (
      authorizationStatus !== AuthorizationStatus.AUTHORIZED &&
      authorizationStatus !== AuthorizationStatus.PROVISIONAL
    ) {
      return;
    }
    lastSignature = signature;
    await applyPlan(settings.name, planReminders(settings, day));
  } catch (e) {
    lastSignature = '';
    if (__DEV__) console.warn('Rappels non ajustés', e);
  }
}

/** Ajuste les rappels au démarrage, au retour au premier plan et après une écriture du carnet. */
export function startReminderMonitoring(): () => void {
  let debounce: ReturnType<typeof setTimeout> | null = null;
  refreshReminders();
  const appSub = AppState.addEventListener('change', state => {
    if (state === 'active') refreshReminders();
  });
  const unsubDb = subscribeDb(() => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(refreshReminders, 2_000);
  });
  return () => {
    appSub.remove();
    unsubDb();
    if (debounce) clearTimeout(debounce);
  };
}

/** Android 12+ : ouvre le réglage « Alarmes et rappels » pour des rappels à l'heure exacte. */
export function openExactAlarmSettings(): Promise<void> {
  return notifee.openAlarmPermissionSettings();
}

export function formatTime(t: { hour: number; minute: number }): string {
  return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(
    2,
    '0',
  )}`;
}
