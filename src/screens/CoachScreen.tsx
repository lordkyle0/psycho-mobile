import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HelpCallButton } from '@/components/coach/HelpCallButton';
import { ListenButton } from '@/components/coach/ListenButton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useEnv } from '@/hooks/useEnv';
import {
  COACH_SUGGESTIONS,
  CRISIS_NOTICE,
  coachPrivacyNote,
  voicePrivacyNote,
} from '@/content/coach';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useCoachStore, type CoachMessage } from '@/stores/coach.store';
import { coachProviderLabel } from '@/services/coach.service';
import { useVoiceStore, type VoicePhase } from '@/stores/voice.store';
import { useTheme } from '@/theme/ThemeContext';
import { radii, spacing } from '@/theme';
import { formatShortDate, parseDayKey } from '@/utils/dates';

const MAX_INPUT = 2000;
const IOS_HEADER_OFFSET = 96;

function voiceStatus(
  phase: VoicePhase,
  partial: string,
  onDevice: boolean,
): string | null {
  if (phase === 'speaking') return 'Le coach te parle.';
  if (phase !== 'listening') return null;
  if (partial) return partial;
  return onDevice
    ? 'Je t’écoute…'
    : 'Je t’écoute… Le service vocal du téléphone traite l’audio.';
}

export function CoachClearButton() {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const hasMessages = useCoachStore(s => s.messages.length > 0);
  const clear = useCoachStore(s => s.clear);
  if (!hasMessages) return null;

  const confirm = () =>
    Alert.alert(
      'Effacer la conversation ?',
      'Elle sera supprimée de ce téléphone.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Effacer', style: 'destructive', onPress: () => clear() },
      ],
    );

  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={confirm}>
      <Text style={styles.clear}>Effacer</Text>
    </Pressable>
  );
}

export function CoachScreen() {
  const env = useEnv();
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const { messages, isHydrated, isThinking, error, setOpen, send, retry } =
    useCoachStore();
  const {
    phase,
    partial,
    speakingId,
    error: voiceError,
    canListen,
    canSpeak,
    onDevice,
    start: startVoice,
    read,
    stop: stopVoice,
  } = useVoiceStore();
  const [draft, setDraft] = useState('');
  const keyboardHeight = useKeyboardHeight();
  const list = useRef<FlatList<CoachMessage>>(null);

  useFocusEffect(
    useCallback(() => {
      setOpen(true);
      return () => {
        setOpen(false);
        stopVoice();
      };
    }, [setOpen, stopVoice]),
  );

  useEffect(() => {
    if (keyboardHeight === 0) return;
    requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
  }, [keyboardHeight]);

  const submit = (text: string) => {
    setDraft('');
    send(text);
  };

  const renderMessage = ({ item }: { item: CoachMessage }) => (
    <View style={styles.message}>
      {item.weekKey ? (
        <Text style={styles.bilanNote}>🧭 Synthèse de la semaine</Text>
      ) : item.bilanDate ? (
        <Text style={styles.bilanNote}>
          ✓ Bilan du {formatShortDate(parseDayKey(item.bilanDate))} validé
        </Text>
      ) : item.role === 'user' ? (
        <View style={styles.userBubble}>
          <Text style={styles.body}>{item.content}</Text>
        </View>
      ) : (
        <Card style={styles.coachCard}>
          <Text selectable style={styles.body}>
            {item.content}
          </Text>
          {item.provider ? (
            <Text style={styles.provider}>
              Réponse via {coachProviderLabel(item.provider)}
            </Text>
          ) : null}
          {canSpeak ? (
            <ListenButton
              active={speakingId === item.id}
              onPress={() =>
                speakingId === item.id
                  ? stopVoice()
                  : read(item.id, item.content)
              }
            />
          ) : null}
        </Card>
      )}
      {item.crisis ? (
        <Card style={styles.crisisCard}>
          <Text style={styles.label}>{CRISIS_NOTICE}</Text>
          <HelpCallButton />
        </Card>
      ) : null}
    </View>
  );

  const status = voiceStatus(phase, partial, onDevice);

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      <KeyboardAvoidingView
        style={[styles.flex, { paddingBottom: keyboardHeight }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? IOS_HEADER_OFFSET : 0}
      >
        <FlatList
          ref={list}
          style={styles.flex}
          data={messages}
          extraData={speakingId}
          keyExtractor={m => m.id}
          renderItem={renderMessage}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => list.current?.scrollToEnd()}
          ListEmptyComponent={
            isHydrated ? (
              <View style={styles.empty}>
                <Text style={styles.h3}>De quoi veux-tu parler ?</Text>
                <Text style={styles.muted}>
                  Le coach lit tes bilans, tes archétypes et tes objectifs.{' '}
                  {coachPrivacyNote(env.isCoachScript)} La conversation n’est
                  pas copiée dans Google Sheets.
                  {canListen ? ` ${voicePrivacyNote(onDevice)}` : ''}
                </Text>
                <View style={styles.chips}>
                  {COACH_SUGGESTIONS.map(s => (
                    <Chip key={s} label={s} onPress={() => submit(s)} />
                  ))}
                </View>
              </View>
            ) : null
          }
          ListFooterComponent={
            <>
              {isThinking ? (
                <View style={styles.status}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.muted}>
                    Le coach réfléchit, cela peut prendre une minute.
                  </Text>
                </View>
              ) : null}
              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.error}>{error}</Text>
                  <Button title="Réessayer" variant="ghost" onPress={retry} />
                </View>
              ) : null}
            </>
          }
        />
        {status ? <Text style={styles.voiceStatus}>{status}</Text> : null}
        {voiceError ? (
          <Text style={[styles.voiceStatus, styles.error]}>{voiceError}</Text>
        ) : null}
        <View style={styles.composer}>
          <View style={styles.flex}>
            <Input
              accessibilityLabel="Ton message au coach"
              placeholder="Écris ici…"
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={MAX_INPUT}
              style={styles.input}
            />
          </View>
          {phase !== 'off' ? (
            <Button
              title="■"
              accessibilityLabel="Arrêter la voix"
              variant="outline"
              onPress={stopVoice}
            />
          ) : canListen && !draft.trim() ? (
            <Button
              title="🎤"
              accessibilityLabel="Parler au coach à voix haute"
              disabled={isThinking || !isHydrated}
              onPress={startVoice}
            />
          ) : (
            <Button
              title="Envoyer"
              disabled={!draft.trim() || isThinking || !isHydrated}
              onPress={() => submit(draft)}
            />
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    flex: { flex: 1 },
    safe: { flex: 1, backgroundColor: colors.backgroundSecondary },
    list: { padding: spacing.lg, gap: spacing.md, flexGrow: 1 },
    message: { gap: spacing.sm },
    userBubble: {
      alignSelf: 'flex-end',
      maxWidth: '85%',
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.primarySoft,
    },
    bilanNote: { ...typography.caption, textAlign: 'center' },
    provider: { ...typography.caption, color: colors.mutedForeground },
    coachCard: {
      gap: spacing.sm,
      borderLeftWidth: 4,
      borderLeftColor: colors.primary,
    },
    crisisCard: {
      borderLeftWidth: 4,
      borderLeftColor: colors.danger,
      gap: spacing.md,
    },
    empty: { gap: spacing.md },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
    },
    errorBox: { gap: spacing.xs, paddingVertical: spacing.sm },
    error: { ...typography.label, color: colors.danger },
    voiceStatus: {
      ...typography.bodySmall,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
    },
    composer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.backgroundSecondary,
    },
    input: { maxHeight: 120, paddingTop: spacing.md },
    h3: typography.h3,
    body: typography.body,
    label: typography.label,
    muted: typography.bodySmall,
    clear: { ...typography.label, color: colors.primary },
  });
}
