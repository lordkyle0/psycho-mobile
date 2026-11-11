import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/theme/ThemeContext';
import { spacing } from '@/theme';
import { addDays, formatLongDate, parseDayKey, toDayKey } from '@/utils/dates';

/** Passe d'un bilan à l'autre, jour par jour, sans dépasser aujourd'hui. */
export function DayNav({
  date,
  onChange,
}: {
  date: string;
  onChange: (date: string) => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const today = toDayKey();
  const isLatest = date >= today;
  const shift = (delta: number) =>
    onChange(toDayKey(addDays(parseDayKey(date), delta)));

  return (
    <Card style={styles.nav}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Jour précédent"
        hitSlop={10}
        onPress={() => shift(-1)}
      >
        <Text style={styles.arrow}>‹</Text>
      </Pressable>
      <View style={styles.center}>
        <Text style={styles.title}>{formatLongDate(parseDayKey(date))}</Text>
        {isLatest ? null : (
          <Pressable accessibilityRole="button" onPress={() => onChange(today)}>
            <Text style={styles.link}>Revenir à aujourd'hui</Text>
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Jour suivant"
        accessibilityState={{ disabled: isLatest }}
        disabled={isLatest}
        hitSlop={10}
        onPress={() => shift(1)}
      >
        <Text style={[styles.arrow, isLatest && styles.arrowOff]}>›</Text>
      </Pressable>
    </Card>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    nav: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    center: { flex: 1, alignItems: 'center', gap: 2 },
    title: { ...typography.label, color: colors.title, textAlign: 'center' },
    link: { ...typography.caption, color: colors.primary },
    arrow: {
      fontSize: 30,
      color: colors.primary,
      paddingHorizontal: spacing.sm,
    },
    arrowOff: { color: colors.border },
  });
}
