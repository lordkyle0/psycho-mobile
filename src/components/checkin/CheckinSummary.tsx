import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import type { Archetype, ArchetypeKey } from '@/content/archetypes';
import type { ArchetypeScore, CheckinInput } from '@/services/journal.service';
import { useTheme } from '@/theme/ThemeContext';
import { radii, spacing } from '@/theme';

type Scores = Partial<Record<ArchetypeKey, ArchetypeScore>>;

const NOTES: [keyof CheckinInput, string][] = [
  ['intention', 'Intention'],
  ['gratitude', 'Gratitudes'],
  ['wins', 'Victoires'],
  ['lessons', 'Leçons'],
  ['notes', 'Notes'],
];

/** Bilan validé : lecture seule, l'édition reste à portée de l'icône. */
export function CheckinSummary({
  checkin,
  scores,
  archetypes,
  onEdit,
}: {
  checkin: CheckinInput;
  scores: Scores;
  archetypes: Archetype[];
  onEdit: () => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );

  const metrics = [
    checkin.sleep_hours != null && `😴 Sommeil ${checkin.sleep_hours} h`,
    checkin.energy != null && `⚡ Énergie ${checkin.energy}/5`,
    checkin.mood != null && `🙂 Humeur ${checkin.mood}/5`,
    checkin.stress != null && `🌡️ Stress ${checkin.stress}/5`,
  ].filter((m): m is string => Boolean(m));

  const notes = NOTES.filter(([field]) => {
    const value = checkin[field];
    return typeof value === 'string' && value.trim().length > 0;
  });

  const rated = archetypes.filter(a => {
    const s = scores[a.key];
    return (
      s &&
      (s.plenitude != null ||
        s.shadow_active != null ||
        s.shadow_passive != null)
    );
  });

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Text style={styles.title}>✓ Bilan validé</Text>
          <Text style={styles.muted}>
            Tout est enregistré. Le crayon permet de le reprendre.
          </Text>
        </View>
        <IconButton icon="✏️" label="Modifier le bilan" onPress={onEdit} />
      </View>

      {metrics.length ? (
        <View style={styles.metrics}>
          {metrics.map(m => (
            <Text key={m} style={styles.metric}>
              {m}
            </Text>
          ))}
        </View>
      ) : null}

      {notes.map(([field, label]) => (
        <View key={field} style={styles.note}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.body}>{String(checkin[field]).trim()}</Text>
        </View>
      ))}

      {rated.length ? (
        <View style={styles.note}>
          <Text style={styles.label}>Archétypes</Text>
          {rated.map(a => {
            const s = scores[a.key]!;
            const parts = [
              s.plenitude != null && `plénitude ${s.plenitude}/5`,
              s.shadow_active != null && `excès ${s.shadow_active}/5`,
              s.shadow_passive != null && `manque ${s.shadow_passive}/5`,
            ].filter(Boolean);
            return (
              <Text key={a.key} style={styles.body}>
                {a.emoji} {a.name} · {parts.join(' · ')}
              </Text>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    card: {
      gap: spacing.md,
      borderLeftWidth: 4,
      borderLeftColor: colors.success,
      backgroundColor: colors.successSoft,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    flex: { flex: 1, gap: spacing.xs },
    title: { ...typography.h3, color: colors.success },
    muted: typography.bodySmall,
    metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    metric: {
      ...typography.label,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.full,
      backgroundColor: colors.card,
      overflow: 'hidden',
    },
    note: { gap: spacing.xs },
    label: typography.label,
    body: typography.body,
  });
}
