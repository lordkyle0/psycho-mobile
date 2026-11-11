import React, { useMemo } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEnv } from '@/hooks/useEnv';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useLoop } from '@/hooks/useLoop';
import { selectUnread, useCoachStore } from '@/stores/coach.store';
import { useTheme } from '@/theme/ThemeContext';
import { showHint } from '@/utils/hint';
import { radii, shadows, spacing, tabBar } from '@/theme';

const SIZE = 56;
const MAX_BADGE = 9;
const PULSE_MS = 1400;
const PULSE_EASING = Easing.out(Easing.ease);

/** Halo qui bat tant que le coach réfléchit. */
function usePulse(active: boolean) {
  const progress = useLoop(active, PULSE_MS, PULSE_EASING);

  return {
    opacity: progress.interpolate({
      inputRange: [0, 1],
      outputRange: [active ? 0.5 : 0, 0],
    }),
    transform: [
      {
        scale: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 1.7],
        }),
      },
    ],
  };
}

/** Accès au coach depuis les onglets : discret, il s'efface devant le clavier. */
export function CoachFab() {
  const env = useEnv();
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const isThinking = useCoachStore(s => s.isThinking);
  const unread = useCoachStore(selectUnread);
  const pulse = usePulse(isThinking);

  if (!env.isCoachConfigured || keyboardHeight > 0) return null;

  const bottom = insets.bottom + tabBar.margin + tabBar.height + spacing.md;
  const status = isThinking
    ? ', il réfléchit'
    : unread > 0
    ? `, ${unread} message(s) non lu(s)`
    : '';

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom }]}>
      <Animated.View pointerEvents="none" style={[styles.halo, pulse]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Coach${status}`}
        onPress={() => navigation.navigate('Coach')}
        delayLongPress={350}
        onLongPress={() => showHint(`Coach${status}`)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.icon}>{isThinking ? '💭' : '💬'}</Text>
      </Pressable>
      {unread > 0 ? (
        <View pointerEvents="none" style={styles.badge}>
          <Text style={styles.badgeText}>
            {unread > MAX_BADGE ? `${MAX_BADGE}+` : unread}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    anchor: {
      position: 'absolute',
      right: spacing.xl,
      width: SIZE,
      height: SIZE,
    },
    halo: {
      ...StyleSheet.absoluteFill,
      borderRadius: radii.full,
      backgroundColor: colors.primary,
    },
    button: {
      ...shadows.soft,
      width: SIZE,
      height: SIZE,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      shadowColor: colors.shadow,
    },
    pressed: { opacity: 0.85 },
    icon: { fontSize: 24 },
    badge: {
      position: 'absolute',
      top: -spacing.xs,
      right: -spacing.xs,
      minWidth: 22,
      height: 22,
      paddingHorizontal: spacing.xs,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
    },
    badgeText: {
      ...typography.caption,
      color: colors.white,
      fontWeight: '700',
    },
  });
}
