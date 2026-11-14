import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { RingChart } from '@/components/charts';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { useDbQuery } from '@/hooks/useDb';
import {
  describeMeasure,
  guessMeasure,
  measureGoal,
  measureOf,
  MEASURE_METRICS,
  MEASURE_METRIC_KEYS,
  periodDays,
  stepThreshold,
  syncGoalMeasures,
  type GoalMeasure,
  type MeasureDay,
  type MeasureMetric,
} from '@/services/goal-measure.service';
import {
  getGoal,
  GOAL_STATUS_LABELS,
  measureColumns,
  updateGoal,
  type Goal,
  type GoalStatus,
} from '@/services/journal.service';
import { useTheme } from '@/theme/ThemeContext';
import { radii, spacing } from '@/theme';
import { formatShortDate, parseDayKey } from '@/utils/dates';
import { buildRing } from '@/utils/stats';

const STATUSES: GoalStatus[] = ['todo', 'doing', 'done', 'dropped'];
const PROGRESS_STEPS = [0, 25, 50, 75, 100];
const WEEKDAY_INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
/** Au-delà, une case par jour serait illisible : on affiche le compte seul. */
const MAX_DAY_BOXES = 7;

type Props = { goalId: string; accent: string };

/** Progression d'un objectif : remplie par les bilans quand c'est possible, sinon en deux gestes. */
export function GoalTracking({ goalId, accent }: Props) {
  const goal = useDbQuery(() => getGoal(goalId), [goalId]);
  if (!goal) return null;
  return measureOf(goal) ? (
    <AutoTracking goal={goal} accent={accent} />
  ) : (
    <ManualTracking goal={goal} accent={accent} />
  );
}

async function saveMeasure(goal: Goal, measure: GoalMeasure | null) {
  await updateGoal(goal.id, {
    ...measureColumns(measure),
    // Un objectif abandonné reprend vie quand on lui confie un suivi.
    ...(measure && goal.status === 'dropped' ? { status: 'todo' } : {}),
  });
  if (measure) await syncGoalMeasures();
}

function AutoTracking({ goal, accent }: { goal: Goal; accent: string }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const result = useDbQuery(() => measureGoal(goal), [goal]);
  if (!result) return null;
  const { measure, count, target, days } = result;
  const info = MEASURE_METRICS[measure.metric];
  const total = periodDays(goal.period, goal.period_key).length;
  const dropped = goal.status === 'dropped';
  const passed = days.filter(d => !d.future).length;

  const change = (patch: Partial<GoalMeasure>) =>
    saveMeasure(goal, { ...measure, ...patch });

  return (
    <Card style={styles.card}>
      <Text style={styles.h3}>⟳ Suivi automatique</Text>
      <View style={styles.progressRow}>
        <RingChart
          model={buildRing(count, target, 'réussis', `${count}/${target}`)}
          color={goal.status === 'done' ? colors.success : accent}
          size={104}
        />
        <View style={styles.flex}>
          <Text style={styles.label}>
            {info.emoji} {describeMeasure(measure)}
          </Text>
          <Text style={styles.muted}>
            {dropped
              ? 'Objectif abandonné : le suivi est en pause.'
              : count >= target
              ? 'Atteint ! Rempli par tes bilans du soir.'
              : `Rempli par tes bilans du soir : ${count} sur ${target}, ${passed} jour${
                  passed > 1 ? 's' : ''
                } écoulé${passed > 1 ? 's' : ''}.`}
          </Text>
        </View>
      </View>

      {days.length <= MAX_DAY_BOXES ? (
        <View style={styles.days}>
          {days.map(day => (
            <DayBox key={day.date} day={day} single={days.length === 1} />
          ))}
        </View>
      ) : null}

      <Text style={styles.caption}>Ce que l'app compte</Text>
      <View style={styles.wrapRow}>
        {MEASURE_METRIC_KEYS.map(metric => (
          <Chip
            key={metric}
            label={`${MEASURE_METRICS[metric].emoji} ${MEASURE_METRICS[metric].label}`}
            selected={metric === measure.metric}
            onPress={() =>
              change({
                metric,
                threshold:
                  metric === 'bilan' ? null : MEASURE_METRICS[metric].fallback,
              })
            }
          />
        ))}
      </View>
      {measure.metric !== 'bilan' ? (
        <Stepper
          label={
            info.direction === 'max'
              ? 'Au plus, par jour'
              : 'Au moins, par jour'
          }
          value={describeThreshold(measure)}
          onMinus={() => change({ threshold: stepThreshold(measure, -1) })}
          onPlus={() => change({ threshold: stepThreshold(measure, 1) })}
        />
      ) : null}
      {total > 1 ? (
        <Stepper
          label="Nombre de jours"
          value={`${measure.days} sur ${total}`}
          onMinus={() => change({ days: Math.max(1, measure.days - 1) })}
          onPlus={() => change({ days: Math.min(total, measure.days + 1) })}
        />
      ) : null}

      <View style={styles.wrapRow}>
        <Chip
          label={dropped ? '↺ Reprendre' : GOAL_STATUS_LABELS.dropped}
          selected={dropped}
          onPress={async () => {
            await updateGoal(goal.id, { status: dropped ? 'todo' : 'dropped' });
            if (dropped) await syncGoalMeasures();
          }}
        />
      </View>
      <Button
        title="Suivre à la main"
        variant="ghost"
        onPress={() => saveMeasure(goal, null)}
      />
    </Card>
  );
}

function describeThreshold(measure: GoalMeasure): string {
  const info = MEASURE_METRICS[measure.metric];
  const value = measure.threshold ?? info.fallback;
  const text = Number.isInteger(value)
    ? String(value)
    : value.toFixed(1).replace('.', ',');
  if (measure.metric === 'sleep_hours') return `${text} h`;
  if (measure.metric === 'practices') return `${text} sur 6`;
  return `${text}/5`;
}

function DayBox({ day, single }: { day: MeasureDay; single: boolean }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const date = parseDayKey(day.date);
  const mark = day.future ? '' : day.ok ? '✓' : day.ok === false ? '✕' : '·';
  const state = day.future
    ? 'à venir'
    : day.ok
    ? 'réussi'
    : day.ok === false
    ? 'pas atteint'
    : 'pas de bilan';
  return (
    <View
      accessible
      accessibilityLabel={`${formatShortDate(date)} : ${state}`}
      style={[
        styles.day,
        day.ok && styles.dayOk,
        day.ok === false && styles.dayMissed,
        day.future && styles.dayFuture,
      ]}
    >
      <Text style={styles.caption}>
        {single ? formatShortDate(date) : WEEKDAY_INITIALS[date.getDay()]}
      </Text>
      <Text style={styles.dayMark}>{mark}</Text>
    </View>
  );
}

function Stepper({
  label,
  value,
  onMinus,
  onPlus,
}: {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  return (
    <View style={styles.between}>
      <Text style={[styles.label, styles.flex]}>{label}</Text>
      <IconButton icon="−" label={`${label} : moins`} onPress={onMinus} />
      <Text style={styles.value}>{value}</Text>
      <IconButton icon="+" label={`${label} : plus`} onPress={onPlus} />
    </View>
  );
}

function ManualTracking({ goal, accent }: { goal: Goal; accent: string }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const guess = guessMeasure(goal.title, goal.period);
  const progress = goal.status === 'done' ? 100 : goal.progress ?? 0;

  const setStatus = (status: GoalStatus) =>
    updateGoal(
      goal.id,
      status === 'done' ? { status, progress: 100 } : { status },
    );

  const setProgress = (value: number) =>
    updateGoal(goal.id, {
      progress: value,
      status:
        value === 100
          ? 'done'
          : value > 0
          ? 'doing'
          : goal.status === 'dropped'
          ? 'dropped'
          : 'todo',
    });

  const startAuto = (metric: MeasureMetric) => {
    const fallback =
      guess?.metric === metric
        ? guess
        : {
            metric,
            threshold:
              metric === 'bilan' ? null : MEASURE_METRICS[metric].fallback,
            days: periodDays(goal.period, goal.period_key).length,
          };
    return saveMeasure(goal, fallback);
  };

  return (
    <Card style={styles.card}>
      <Text style={styles.h3}>Progression</Text>
      <View style={styles.progressRow}>
        <RingChart
          model={buildRing(progress, 100, 'progression')}
          color={goal.status === 'done' ? colors.success : accent}
          size={104}
        />
        <View style={[styles.flex, styles.gap]}>
          <Text style={styles.caption}>Où en es-tu ?</Text>
          <View style={styles.wrapRow}>
            {PROGRESS_STEPS.map(step => (
              <Chip
                key={step}
                label={`${step} %`}
                selected={progress === step}
                onPress={() => setProgress(step)}
              />
            ))}
          </View>
        </View>
      </View>
      <View style={styles.wrapRow}>
        {STATUSES.map(status => (
          <Chip
            key={status}
            label={GOAL_STATUS_LABELS[status]}
            selected={goal.status === status}
            onPress={() => setStatus(status)}
          />
        ))}
      </View>

      <View style={styles.separator} />
      <Text style={styles.label}>⟳ Remplir avec mes bilans</Text>
      {guess ? (
        <>
          <Text style={styles.muted}>
            Cet objectif peut se suivre seul : {describeMeasure(guess)}.
          </Text>
          <Button
            title="Activer le suivi automatique"
            onPress={() => saveMeasure(goal, guess)}
          />
        </>
      ) : (
        <Text style={styles.muted}>
          Si cet objectif porte sur ton sommeil, ton humeur, ton énergie, ton
          stress, ton bilan ou tes pratiques, l'app peut le remplir à partir de
          tes bilans du soir :
        </Text>
      )}
      <View style={styles.wrapRow}>
        {MEASURE_METRIC_KEYS.filter(m => m !== guess?.metric).map(metric => (
          <Chip
            key={metric}
            label={`${MEASURE_METRICS[metric].emoji} ${MEASURE_METRICS[metric].label}`}
            onPress={() => startAuto(metric)}
          />
        ))}
      </View>
    </Card>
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
    caption: typography.caption,
    value: { ...typography.label, minWidth: 64, textAlign: 'center' },
    flex: { flex: 1 },
    gap: { gap: spacing.sm },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
    },
    between: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    separator: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    days: { flexDirection: 'row', gap: spacing.xs },
    day: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
      paddingVertical: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dayOk: { backgroundColor: colors.successSoft, borderColor: colors.success },
    dayMissed: {
      backgroundColor: colors.dangerSoft,
      borderColor: colors.danger,
    },
    dayFuture: { opacity: 0.45 },
    dayMark: { ...typography.label, minHeight: 20 },
  });
}
