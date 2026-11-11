import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';
import { radii } from '@/theme';
import { showHint } from '@/utils/hint';

const SIZE = 38;

type IconButtonProps = {
  icon: string;
  /** Lu par les lecteurs d'écran et affiché à l'appui long. */
  label: string;
  onPress: () => void;
  style?: ViewStyle;
};

/** Bouton discret réduit à une icône. */
export function IconButton({ icon, label, onPress, style }: IconButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      delayLongPress={350}
      onPress={onPress}
      onLongPress={() => showHint(label)}
      style={({ pressed }) => [styles.base, pressed && styles.pressed, style]}
    >
      <Text style={styles.icon}>{icon}</Text>
    </Pressable>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    base: {
      width: SIZE,
      height: SIZE,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    pressed: { opacity: 0.6 },
    icon: { fontSize: 17 },
  });
}
