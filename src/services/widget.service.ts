import { AppState, Linking } from 'react-native';
import type { Profile } from '@/content/archetypes';
import { buildProgram } from '@/content/program';
import { openTab } from '@/navigation/navigation-ref';
import TodayWidget from '@/specs/NativeTodayWidget';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import { toDayKey } from '@/utils/dates';
import { currentStreak, getCheckin, recentPlenitude } from './journal.service';
import { subscribe as subscribeDb } from './local-db.service';

/** Adresse ouverte par un appui sur le widget (voir TodayWidgetProvider.kt). */
export const WIDGET_CHECKIN_URL = 'psycho://checkin';

export type WidgetState = {
  date: string;
  streak: number;
  /** Archétype du jour, ex. « 👑 Roi ». Jamais de note du carnet : le widget est visible sans déverrouiller l'app. */
  focus: string;
  morningDone: boolean;
  eveningDone: boolean;
};

export function buildWidgetState(today: string, profile: Profile): WidgetState {
  const checkin = getCheckin(today);
  const { plans, shown } = usePlanStore.getState();
  const { focus } = buildProgram(
    today,
    profile,
    recentPlenitude(7, today),
    plans[today],
    shown,
  );
  return {
    date: today,
    streak: currentStreak(today),
    focus: `${focus.emoji} ${focus.name}`,
    morningDone: !!checkin?.morning_done,
    eveningDone: !!checkin?.evening_done,
  };
}

let lastSent = '';

/** Envoie l'état du jour au widget, seulement s'il a changé. */
export function refreshWidget(): void {
  const { profile } = useSettingsStore.getState();
  if (!TodayWidget || !profile) return;
  const state = buildWidgetState(toDayKey(), profile);
  const signature = JSON.stringify(state);
  if (signature === lastSent) return;
  lastSent = signature;
  TodayWidget.update(
    state.date,
    state.streak,
    state.focus,
    state.morningDone,
    state.eveningDone,
  );
}

function openFromWidget(url: string | null) {
  if (url === WIDGET_CHECKIN_URL) openTab('Checkin');
}

/** Tient le widget à jour et ouvre le bilan quand on appuie dessus. */
export function startWidgetMonitoring(): () => void {
  let debounce: ReturnType<typeof setTimeout> | null = null;
  refreshWidget();
  Linking.getInitialURL()
    .then(openFromWidget)
    .catch(() => undefined);
  const linkSub = Linking.addEventListener('url', event =>
    openFromWidget(event.url),
  );
  const appSub = AppState.addEventListener('change', state => {
    if (state === 'active') refreshWidget();
  });
  const unsubDb = subscribeDb(() => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(refreshWidget, 1_000);
  });
  const unsubPlans = usePlanStore.subscribe(refreshWidget);
  return () => {
    linkSub.remove();
    appSub.remove();
    unsubDb();
    unsubPlans();
    if (debounce) clearTimeout(debounce);
  };
}
