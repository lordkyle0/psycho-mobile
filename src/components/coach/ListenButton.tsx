import React, { useMemo } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLoop } from '@/hooks/useLoop';
import { useTheme } from '@/theme/ThemeContext';
import { radii, spacing } from '@/theme';
import { showHint } from '@/utils/hint';

const WAVE_MS = 900;
const WAVE_STEPS = [0, 0.25, 0.5, 0.75, 1];
const BARS = [
  [0.4, 1, 0.5, 0.8, 0.4],
  [1, 0.4, 0.9, 0.5, 1],
  [0.5, 0.8, 0.4, 1, 0.5],
];

type ListenButtonProps = {
  /** Ce message est en train d'être lu. */
  active: boolean;
  onPress: () => void;
};

/** Écouter un message : des barres bougent pendant la lecture, et un appui l'arrête. */
export function ListenButton({ active, onPress }: ListenButtonProps) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const wave = useLoop(active, WAVE_MS);
  const label = active ? 'Arrêter la lecture' : 'Écouter ce message';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      delayLongPress={350}
      onLongPress={() => showHint(label)}
      style={styles.row}
    >
      {active ? (
        <View style={styles.bars}>
          {BARS.map((heights, index) => (
            <Animated.View
              key={index}
              style={[
                styles.bar,
                {
                  transform: [
                    {
                      scaleY: wave.interpolate({
                        inputRange: WAVE_STEPS,
                        outputRange: heights,
                      }),
                    },
                  ],
                },
              ]}
            />
          ))}
        </View>
      ) : null}
      <Text style={styles.label}>{active ? 'Arrêter' : '🔊 Écouter'}</Text>
    </Pressable>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    bars: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 18 },
    bar: {
      width: 4,
      height: 18,
      borderRadius: radii.full,
      backgroundColor: colors.primary,
    },
    label: { ...typography.label, color: colors.primary },
  });
}
