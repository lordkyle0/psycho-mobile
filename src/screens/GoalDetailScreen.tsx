import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RingChart } from '@/components/charts';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ARCHETYPES, archetypesForProfile } from '@/content/archetypes';
import { useDbQuery } from '@/hooks/useDb';
import type { RootStackParamList } from '@/navigation/types';
import {
  createGoal,
  deleteGoal,
  getGoal,
  GOAL_STATUS_LABELS,
  listSteps,
  STEP_PERIOD,
  updateGoal,
  type Goal,
  type GoalStatus,
} from '@/services/journal.service';
import { useSettingsStore } from '@/stores/settings.store';
import { useTheme } from '@/theme/ThemeContext';
import { spacing } from '@/theme';
import { PERIOD_LABELS, periodKey, type Period } from '@/utils/dates';
import { buildRing } from '@/utils/stats';

const REPEAT_LABELS: Record<Period, string> = {
  day: 'chaque jour',
  week: 'chaque semaine',
  month: 'chaque mois',
  quarter: 'chaque trimestre',
  year: 'chaque année',
};

type Props = NativeStackScreenProps<RootStackParamList, 'GoalDetail'>;

const STATUSES: GoalStatus[] = ['todo', 'doing', 'done', 'dropped'];

export function GoalDetailScreen({ route, navigation }: Props) {
  const { typography } = useTheme();
  const goal = useMemo(
    () => getGoal(route.params.goalId),
    [route.params.goalId],
  );

  useEffect(() => {
    if (goal) {
      navigation.setOptions({
        title: `${PERIOD_LABELS[goal.period]} · ${goal.period_key}`,
      });
    }
  }, [goal, navigation]);

  if (!goal) {
    return (
      <Screen nested>
        <Text style={typography.bodySmall}>Objectif introuvable.</Text>
      </Screen>
    );
  }
  return (
    <Editor
      key={goal.id}
      goal={goal}
      onDeleted={() => navigation.goBack()}
      onOpen={goalId => navigation.push('GoalDetail', { goalId })}
    />
  );
}

function Editor({
  goal,
  onDeleted,
  onOpen,
}: {
  goal: Goal;
  onDeleted: () => void;
  onOpen: (goalId: string) => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const profile = useSettingsStore(s => s.profile) ?? 'integral';
  const [title, setTitle] = useState(goal.title);
  const [notes, setNotes] = useState(goal.notes ?? '');
  const [status, setStatus] = useState(goal.status);
  const [progress, setProgress] = useState(goal.progress ?? 0);
  const [archetype, setArchetype] = useState(goal.archetype);
  const [recurring, setRecurring] = useState(!!goal.recurring);
  const [stepTitle, setStepTitle] = useState('');
  const deleted = useRef(false);
  const stepPeriod = STEP_PERIOD[goal.period];
  const related = useDbQuery(
    () => ({
      steps: listSteps(goal.id),
      parent: goal.parent_id ? getGoal(goal.parent_id) : null,
    }),
    [goal.id, goal.parent_id],
  );
  const stepsDone = related.steps.filter(s => s.status === 'done').length;

  const addStep = async () => {
    const trimmed = stepTitle.trim();
    if (!trimmed || !stepPeriod) return;
    setStepTitle('');
    await createGoal(
      stepPeriod,
      periodKey(stepPeriod, new Date()),
      trimmed,
      archetype,
      goal.id,
    );
  };

  // Enregistre le texte en cours si l'on quitte l'écran sans perte de focus.
  const latest = useRef({ title, notes });
  useEffect(() => {
    latest.current = { title, notes };
  }, [title, notes]);
  useEffect(
    () => () => {
      if (deleted.current) return;
      const { title: t, notes: n } = latest.current;
      if (n !== (goal.notes ?? '') || (t.trim() && t.trim() !== goal.title)) {
        updateGoal(goal.id, { notes: n, title: t.trim() || goal.title });
      }
    },
    [goal],
  );

  const changeStatus = (s: GoalStatus) => {
    setStatus(s);
    if (s === 'done') {
      setProgress(100);
      updateGoal(goal.id, { status: s, progress: 100 });
    } else {
      updateGoal(goal.id, { status: s });
    }
  };

  const changeProgress = (delta: number) => {
    const p = Math.max(0, Math.min(100, progress + delta));
    const s: GoalStatus =
      p === 100 ? 'done' : p > 0 && status === 'todo' ? 'doing' : status;
    setProgress(p);
    setStatus(s);
    updateGoal(goal.id, { progress: p, status: s });
  };

  const remove = () => {
    Alert.alert('Supprimer cet objectif ?', goal.title, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          deleted.current = true;
          await deleteGoal(goal.id);
          onDeleted();
        },
      },
    ]);
  };

  const accent = archetype ? ARCHETYPES[archetype].color : colors.primary;

  return (
    <Screen nested>
      <Card style={styles.card}>
        {related.parent ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ouvrir l'objectif ${related.parent.title}`}
            onPress={() => related.parent && onOpen(related.parent.id)}
          >
            <Text style={styles.link}>↑ Étape de : {related.parent.title}</Text>
          </Pressable>
        ) : null}
        <Input
          label="Intitulé"
          value={title}
          onChangeText={setTitle}
          onBlur={() =>
            title.trim() && updateGoal(goal.id, { title: title.trim() })
          }
        />
        <View style={styles.between}>
          <Text style={styles.label}>
            🔁 Répéter {REPEAT_LABELS[goal.period]}
          </Text>
          <Switch
            accessibilityLabel={`Répéter ${REPEAT_LABELS[goal.period]}`}
            value={recurring}
            onValueChange={value => {
              setRecurring(value);
              updateGoal(goal.id, { recurring: value ? 1 : 0 });
            }}
            trackColor={{ true: colors.primary, false: colors.border }}
          />
        </View>
        {recurring ? (
          <Text style={styles.muted}>
            Il sera recréé à zéro à chaque nouvelle période. Pour arrêter, coupe
            la répétition ou supprime l'objectif.
          </Text>
        ) : null}
      </Card>

      {stepPeriod ? (
        <Card style={styles.card}>
          <Text style={styles.h3}>Étapes</Text>
          {related.steps.length > 0 ? (
            <>
              <Text style={styles.muted}>
                {stepsDone}/{related.steps.length} étape
                {related.steps.length > 1 ? 's' : ''} atteinte
                {stepsDone > 1 ? 's' : ''}
              </Text>
              <ProgressBar
                value={(stepsDone / related.steps.length) * 100}
                color={colors.success}
              />
            </>
          ) : (
            <Text style={styles.muted}>
              Découpe cet objectif en étapes plus courtes : chacune devient un
              objectif de l'horizon « {PERIOD_LABELS[stepPeriod].toLowerCase()}{' '}
              ».
            </Text>
          )}
          {related.steps.map(step => (
            <Pressable
              key={step.id}
              accessibilityRole="button"
              accessibilityLabel={`Étape ${step.title}, ${
                GOAL_STATUS_LABELS[step.status]
              }`}
              onPress={() => onOpen(step.id)}
              style={styles.between}
            >
              <Text
                style={[
                  styles.label,
                  styles.flex,
                  step.status === 'dropped' && styles.strike,
                ]}
              >
                {step.status === 'done' ? '✓ ' : '• '}
                {step.title}
              </Text>
              <Text style={styles.muted}>{step.period_key}</Text>
            </Pressable>
          ))}
          <Input
            placeholder={`Nouvelle étape (${PERIOD_LABELS[
              stepPeriod
            ].toLowerCase()} en cours)…`}
            value={stepTitle}
            onChangeText={setStepTitle}
            onSubmitEditing={addStep}
            returnKeyType="done"
          />
          <Button
            title="Ajouter l'étape"
            variant="outline"
            onPress={addStep}
            disabled={!stepTitle.trim()}
          />
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text style={styles.h3}>Statut et progression</Text>
        <View style={styles.wrapRow}>
          {STATUSES.map(s => (
            <Chip
              key={s}
              label={GOAL_STATUS_LABELS[s]}
              selected={status === s}
              onPress={() => changeStatus(s)}
            />
          ))}
        </View>
        <View style={styles.progressRow}>
          <RingChart
            model={buildRing(progress, 100, 'progression')}
            color={status === 'done' ? colors.success : accent}
            size={110}
          />
          <View style={styles.steps}>
            <Button
              title="+10 %"
              variant="outline"
              onPress={() => changeProgress(10)}
            />
            <Button
              title="+25 %"
              variant="outline"
              onPress={() => changeProgress(25)}
            />
            <Button
              title="−10 %"
              variant="ghost"
              onPress={() => changeProgress(-10)}
            />
          </View>
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h3}>Archétype associé</Text>
        <View style={styles.wrapRow}>
          <Chip
            label="Aucun"
            selected={archetype == null}
            onPress={() => {
              setArchetype(null);
              updateGoal(goal.id, { archetype: null });
            }}
          />
          {archetypesForProfile(profile).map(a => (
            <Chip
              key={a.key}
              label={`${a.emoji} ${a.name}`}
              color={a.color}
              selected={archetype === a.key}
              onPress={() => {
                setArchetype(a.key);
                updateGoal(goal.id, { archetype: a.key });
              }}
            />
          ))}
        </View>
        {archetype ? (
          <Text style={styles.muted}>{ARCHETYPES[archetype].essence}</Text>
        ) : null}
      </Card>

      <Card style={styles.card}>
        <Input
          label="Notes"
          placeholder="Pourquoi cet objectif ? Étapes, obstacles, apprentissages…"
          value={notes}
          onChangeText={setNotes}
          onBlur={() => updateGoal(goal.id, { notes })}
          multiline
          style={styles.multiline}
        />
      </Card>

      <Button title="Supprimer l'objectif" variant="danger" onPress={remove} />
    </Screen>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    card: { gap: spacing.md },
    h3: typography.h3,
    label: typography.label,
    muted: typography.bodySmall,
    link: { ...typography.caption, color: colors.primary },
    flex: { flex: 1 },
    strike: { textDecorationLine: 'line-through', opacity: 0.7 },
    between: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
    },
    steps: { flex: 1, gap: spacing.sm },
    multiline: {
      minHeight: 160,
      textAlignVertical: 'top',
      paddingTop: spacing.md,
      color: colors.foreground,
    },
  });
}
