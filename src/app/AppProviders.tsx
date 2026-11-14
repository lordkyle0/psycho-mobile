import React, { useEffect, useMemo, useState } from 'react';
import { AppState, StatusBar } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LockScreen } from '@/components/layout/LockScreen';
import { LoadingScreen } from '@/components/layout/Screen';
import {
  flushPendingNavigation,
  navigationRef,
} from '@/navigation/navigation-ref';
import { RootNavigator } from '@/navigation/RootNavigator';
import { startCoachMemory } from '@/services/coach-memory.service';
import { startGoalMeasureMonitoring } from '@/services/goal-measure.service';
import { rollRecurringGoals } from '@/services/journal.service';
import { hydrateDb } from '@/services/local-db.service';
import {
  setupNotificationHandlers,
  startReminderMonitoring,
} from '@/services/notifications.service';
import { startPlanMonitoring } from '@/services/plan.service';
import { startSyncMonitoring } from '@/services/sync.service';
import { startWidgetMonitoring } from '@/services/widget.service';
import { useAccessStore } from '@/stores/access.store';
import { useCoachMemoryStore } from '@/stores/coach-memory.store';
import { useCoachStore } from '@/stores/coach.store';
import { useLibraryStore } from '@/stores/library.store';
import { useLockStore } from '@/stores/lock.store';
import { usePlanStore } from '@/stores/plan.store';
import { useSettingsStore } from '@/stores/settings.store';
import { useVoiceStore } from '@/stores/voice.store';
import { ThemeProvider, useTheme } from '@/theme';

function AppContent() {
  const { colors, isDark } = useTheme();
  const settingsHydrated = useSettingsStore(s => s.isHydrated);
  const accessHydrated = useAccessStore(s => s.isHydrated);
  const hydrateSettings = useSettingsStore(s => s.hydrate);
  const hydrateCoach = useCoachStore(s => s.hydrate);
  const hydratePlans = usePlanStore(s => s.hydrate);
  const hydrateLibrary = useLibraryStore(s => s.hydrate);
  const loadVoice = useVoiceStore(s => s.load);
  const locked = useLockStore(s => s.locked);
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    hydrateSettings();
    useAccessStore.getState().hydrate();
    hydrateCoach();
    useCoachMemoryStore.getState().hydrate();
    hydratePlans();
    hydrateLibrary();
    loadVoice();
    hydrateDb()
      .catch(e => console.warn('Lecture de la base locale impossible', e))
      .finally(() => setDbReady(true));
  }, [hydrateSettings, hydrateCoach, hydratePlans, hydrateLibrary, loadVoice]);

  const ready = settingsHydrated && accessHydrated && dbReady;

  useEffect(() => {
    if (!settingsHydrated) return;
    const lock = useLockStore.getState();
    lock.start();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') lock.onForeground();
      else lock.onBackground();
    });
    return () => subscription.remove();
  }, [settingsHydrated]);

  useEffect(() => {
    if (!ready) return;
    const stopSync = startSyncMonitoring();
    const stopPlans = startPlanMonitoring();
    const stopNotifications = setupNotificationHandlers();
    const stopReminders = startReminderMonitoring();
    const stopWidget = startWidgetMonitoring();
    const stopMemory = startCoachMemory();
    const stopGoalMeasures = startGoalMeasureMonitoring();
    // Au démarrage et au retour dans l'app : un nouveau jour peut avoir commencé.
    rollRecurringGoals();
    const goalsSub = AppState.addEventListener('change', state => {
      if (state === 'active') rollRecurringGoals();
    });
    return () => {
      stopSync();
      stopPlans();
      stopNotifications();
      stopReminders();
      stopWidget();
      stopMemory();
      stopGoalMeasures();
      goalsSub.remove();
    };
  }, [ready]);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.backgroundSecondary,
        card: colors.card,
        text: colors.title,
        border: colors.border,
      },
    };
  }, [isDark, colors]);

  if (!ready) return <LoadingScreen />;

  return (
    <>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.backgroundSecondary}
      />
      <NavigationContainer
        ref={navigationRef}
        theme={navigationTheme}
        onReady={flushPendingNavigation}
      >
        <RootNavigator />
      </NavigationContainer>
      {locked ? <LockScreen /> : null}
    </>
  );
}

export function AppProviders() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
