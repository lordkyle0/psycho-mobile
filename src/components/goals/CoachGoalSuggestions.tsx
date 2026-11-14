import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useEnv } from '@/hooks/useEnv';
import { ARCHETYPES } from '@/content/archetypes';
import { coachPrivacyNote } from '@/content/coach';
import {
  suggestGoals,
  type GoalSuggestion,
} from '@/services/goal-suggestions.service';
import { describeMeasure } from '@/services/goal-measure.service';
import { createGoal } from '@/services/journal.service';
import { useTheme } from '@/theme/ThemeContext';
import { spacing } from '@/theme';

/** Le coach propose, la personne choisit : rien n'est ajouté sans son geste. */
export function CoachGoalSuggestions({
  period,
  periodKey,
  periodLabel,
  existing,
}: {
  period: 'day' | 'week';
  periodKey: string;
  periodLabel: string;
  existing: string[];
}) {
  const env = useEnv();
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<GoalSuggestion[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  const ask = async () => {
    setLoading(true);
    setMessage(null);
    const result = await suggestGoals(period, periodLabel, existing);
    setLoading(false);
    if (result.ok) setSuggestions(result.suggestions);
    else setMessage(result.message);
  };

  const remove = (title: string) =>
    setSuggestions(list => list.filter(s => s.title !== title));

  const accept = async (suggestion: GoalSuggestion) => {
    remove(suggestion.title);
    await createGoal(
      period,
      periodKey,
      suggestion.title,
      suggestion.archetype,
      null,
      suggestion.measure,
    );
  };

  return (
    <Card style={styles.card}>
      <Button
        title={
          suggestions.length
            ? '✨ Autres suggestions du coach'
            : '✨ Suggestions du coach'
        }
        variant="outline"
        loading={loading}
        onPress={ask}
      />
      <Text style={styles.muted}>
        Le coach lit tes bilans et tes objectifs pour te proposer jusqu’à trois
        objectifs. {coachPrivacyNote(env.isCoachScript)}
      </Text>
      {loading ? <ActivityIndicator color={colors.primary} /> : null}
      {message ? <Text style={styles.error}>{message}</Text> : null}
      {suggestions.map(s => {
        const archetype = s.archetype ? ARCHETYPES[s.archetype] : null;
        return (
          <View key={s.title} style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.title}>
                {archetype ? `${archetype.emoji} ` : ''}
                {s.title}
              </Text>
              {s.why ? <Text style={styles.muted}>{s.why}</Text> : null}
              {s.measure ? (
                <Text style={styles.auto}>
                  ⟳ Suivi automatique : {describeMeasure(s.measure)}
                </Text>
              ) : null}
            </View>
            <IconButton
              icon="➕"
              label="Ajouter cet objectif"
              onPress={() => accept(s)}
            />
            <IconButton
              icon="✕"
              label="Ignorer cette suggestion"
              onPress={() => remove(s.title)}
            />
          </View>
        );
      })}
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
      borderLeftColor: colors.violet,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    flex: { flex: 1, gap: spacing.xs },
    title: typography.label,
    muted: typography.bodySmall,
    auto: { ...typography.caption, color: colors.primary },
    error: { ...typography.label, color: colors.danger },
  });
}
