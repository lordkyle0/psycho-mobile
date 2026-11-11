import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { HelpCallButton } from '@/components/coach/HelpCallButton';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { TimeStepper } from '@/components/ui/TimeStepper';
import { useEnv } from '@/hooks/useEnv';
import {
  bilanReactionNote,
  HELP_PRESETS,
  coachPrivacyNote,
  LIBRARY_NOTE,
  MEMORY_NOTE,
  PLAN_NOTE,
  voicePrivacyNote,
} from '@/content/coach';
import { PROFILE_LABELS, type Profile } from '@/content/archetypes';
import { allPhilosophy, allVerses } from '@/content/readings';
import { useDbQuery } from '@/hooks/useDb';
import {
  isBackupAvailable,
  restoreBackupFile,
  saveBackupFile,
} from '@/services/backup.service';
import { countDirty } from '@/services/local-db.service';
import {
  formatTime,
  openExactAlarmSettings,
  refreshReminders,
  scheduleReminders,
} from '@/services/notifications.service';
import { canLock, disableLock, enableLock } from '@/services/secure.service';
import { syncNow } from '@/services/sync.service';
import { useAccessStore } from '@/stores/access.store';
import { useCoachMemoryStore } from '@/stores/coach-memory.store';
import { useLibraryStore } from '@/stores/library.store';
import { useSettingsStore, type ReminderTime } from '@/stores/settings.store';
import { useSyncStore } from '@/stores/sync.store';
import type { ThemeMode } from '@/stores/theme.store';
import { useVoiceStore } from '@/stores/voice.store';
import { useTheme } from '@/theme/ThemeContext';
import { spacing } from '@/theme';

const UNAVAILABLE = '⚪ Indisponible pour le moment';
const PROFILES: Profile[] = ['masculin', 'feminin', 'integral'];
const THEME_MODES: Array<{ mode: ThemeMode; label: string }> = [
  { mode: 'system', label: 'Système' },
  { mode: 'light', label: 'Clair' },
  { mode: 'dark', label: 'Sombre' },
];

export function SettingsScreen() {
  const env = useEnv();
  const { colors, typography, mode, setMode } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const settings = useSettingsStore();
  const isSyncing = useSyncStore(s => s.isSyncing);
  const isOnline = useSyncStore(s => s.isOnline);
  const canListen = useVoiceStore(s => s.canListen);
  const onDevice = useVoiceStore(s => s.onDevice);
  const pending = useDbQuery(countDirty, []);
  const addedCount = useLibraryStore(
    s => s.verses.length + s.philosophy.length,
  );
  const pendingLabel = `${pending} modification${
    pending > 1 ? 's' : ''
  } en attente`;

  const memoryNotes = useCoachMemoryStore(s => s.notes);
  const savedCode = useAccessStore(s => s.token);
  const setAccessCode = useAccessStore(s => s.setToken);
  const [code, setCode] = useState('');
  const [helpName, setHelpName] = useState(settings.helpName);
  const [helpPhone, setHelpPhone] = useState(settings.helpPhone);
  const [name, setName] = useState(settings.name);
  const [morning, setMorning] = useState(settings.morning);
  const [evening, setEvening] = useState(settings.evening);
  const remindersChanged =
    JSON.stringify(morning) !== JSON.stringify(settings.morning) ||
    JSON.stringify(evening) !== JSON.stringify(settings.evening);

  const saveReminders = async () => {
    const ok = await scheduleReminders({
      name: settings.name,
      morning,
      evening,
    });
    await settings.update({ morning, evening });
    Alert.alert(
      ok ? 'Rappels programmés' : 'Permission refusée',
      ok
        ? `Matin : ${
            morning.enabled ? formatTime(morning) : 'désactivé'
          }\nSoir : ${evening.enabled ? formatTime(evening) : 'désactivé'}`
        : "Autorise les notifications pour l'application dans les réglages du téléphone.",
    );
  };

  const runSync = async () => {
    const res = await syncNow();
    Alert.alert(
      res.ok ? 'Synchronisation réussie' : 'Synchronisation',
      res.message,
    );
  };

  const removeMemoryNote = (index: number) =>
    Alert.alert('Retirer cette note ?', memoryNotes[index], [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: () => useCoachMemoryStore.getState().remove(index),
      },
    ]);

  const clearMemory = () =>
    Alert.alert(
      'Effacer la mémoire du coach ?',
      'Le coach repart de zéro. Ta conversation et ton carnet ne changent pas.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Effacer',
          style: 'destructive',
          onPress: () => useCoachMemoryStore.getState().clear(),
        },
      ],
    );

  const saveCode = async () => {
    await setAccessCode(code);
    setCode('');
    await runSync();
  };

  const removeCode = () =>
    Alert.alert(
      "Retirer le code d'accès ?",
      'La synchronisation et le coach s’arrêtent. Ton carnet reste sur le téléphone.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Retirer',
          style: 'destructive',
          onPress: () => setAccessCode(''),
        },
      ],
    );

  const saveBackup = async () => {
    const status = await saveBackupFile();
    if (status === 'done') {
      Alert.alert(
        'Sauvegarde enregistrée',
        "Le fichier n'est pas chiffré : garde-le dans un endroit sûr.",
      );
    } else if (status === 'failed') {
      Alert.alert('Sauvegarde', "Le fichier n'a pas pu être enregistré.");
    }
  };

  const restoreBackup = async () => {
    const result = await restoreBackupFile();
    if (!result) return;
    Alert.alert(
      result.ok ? 'Sauvegarde restaurée' : 'Restauration',
      result.ok
        ? `${result.rows} élément${result.rows > 1 ? 's' : ''} du carnet et ${
            result.messages
          } message${
            result.messages > 1 ? 's' : ''
          } repris. Ce que le téléphone contenait déjà est conservé.`
        : result.message,
    );
  };

  const toggleLock = async (appLock: boolean) => {
    if (!appLock) {
      await disableLock();
      await settings.update({ appLock: false });
      return;
    }
    if (!(await canLock())) {
      Alert.alert(
        'Verrouillage indisponible',
        "Ajoute d'abord une empreinte ou un code dans les réglages de sécurité du téléphone.",
      );
      return;
    }
    if (await enableLock()) await settings.update({ appLock: true });
  };

  return (
    <Screen title="Réglages">
      <Card style={styles.card}>
        <Text style={styles.h3}>Profil</Text>
        <Input
          label="Prénom"
          value={name}
          onChangeText={setName}
          onBlur={() => settings.update({ name: name.trim() })}
        />
        <Text style={styles.label}>Archétypes suivis</Text>
        <View style={styles.list}>
          {PROFILES.map(p => (
            <Chip
              key={p}
              label={PROFILE_LABELS[p]}
              selected={settings.profile === p}
              onPress={() => settings.update({ profile: p })}
            />
          ))}
        </View>
        <Text style={styles.label}>Thème</Text>
        <View style={styles.wrapRow}>
          {THEME_MODES.map(t => (
            <Chip
              key={t.mode}
              label={t.label}
              selected={mode === t.mode}
              onPress={() => setMode(t.mode)}
            />
          ))}
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h3}>Rappels</Text>
        <ReminderEditor
          label="🌅 Matin — programme du jour"
          value={morning}
          onChange={setMorning}
        />
        <ReminderEditor
          label="🌙 Soir — bilan et examen"
          value={evening}
          onChange={setEvening}
        />
        <SwitchRow
          label="🎯 Rappels adaptés"
          value={settings.smartReminders}
          onChange={async smartReminders => {
            await settings.update({ smartReminders });
            refreshReminders();
          }}
        />
        <Text style={styles.muted}>
          Pas de rappel quand le bilan est déjà validé, et un rappel de plus en
          fin de soirée si ta série risque de s'arrêter.
        </Text>
        <Button
          title="Enregistrer les rappels"
          onPress={saveReminders}
          disabled={!remindersChanged}
        />
        {Platform.OS === 'android' ? (
          <Button
            title="Autoriser les alarmes exactes"
            variant="ghost"
            onPress={() => openExactAlarmSettings()}
          />
        ) : null}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h3}>Confidentialité</Text>
        <SwitchRow
          label="🔒 Verrouiller le carnet"
          value={settings.appLock}
          onChange={toggleLock}
        />
        <Text style={styles.muted}>
          L'app demande ton empreinte ou le code du téléphone à l'ouverture, et
          après 30 secondes passées ailleurs.
        </Text>
      </Card>

      {isBackupAvailable ? (
        <Card style={styles.card}>
          <Text style={styles.h3}>Sauvegarde</Text>
          <Text style={styles.muted}>
            Un fichier avec ton carnet, tes objectifs, la conversation avec le
            coach et tes programmes. Tu choisis où l'enregistrer.
          </Text>
          <Button title="Enregistrer une sauvegarde" onPress={saveBackup} />
          <Button
            title="Restaurer une sauvegarde"
            variant="outline"
            onPress={restoreBackup}
          />
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text style={styles.h3}>Synchronisation</Text>
        {env.isSyncConfigured ? (
          <>
            <Text style={styles.muted}>
              {isOnline ? '🟢 En ligne' : '🔴 Hors ligne'} · {pendingLabel}
              {settings.lastSyncAt
                ? ` · dernière synchro ${new Date(
                    settings.lastSyncAt,
                  ).toLocaleString('fr-FR')}`
                : ''}
            </Text>
            {settings.lastSyncMessage ? (
              <Text style={styles.muted}>{settings.lastSyncMessage}</Text>
            ) : null}
            {isSyncing ? <ActivityIndicator color={colors.primary} /> : null}
            <Button
              title="Synchroniser maintenant"
              onPress={runSync}
              disabled={isSyncing}
            />
            {savedCode ? (
              <Button
                title="Retirer le code d'accès"
                variant="ghost"
                onPress={removeCode}
              />
            ) : null}
          </>
        ) : env.hasSyncUrl ? (
          <>
            <Text style={styles.muted}>
              Saisis une fois le code d'accès de ta feuille. Il est gardé dans
              le coffre sécurisé du téléphone, jamais dans une sauvegarde.
            </Text>
            <Input
              label="Code d'accès"
              value={code}
              onChangeText={setCode}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Button
              title="Enregistrer le code"
              onPress={saveCode}
              disabled={code.trim().length === 0}
            />
          </>
        ) : (
          <Text style={styles.muted}>{UNAVAILABLE}</Text>
        )}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h3}>Coach</Text>
        {env.isCoachConfigured ? (
          <>
            <Text style={styles.muted}>🟢 Disponible</Text>
            <Text style={styles.muted}>
              {coachPrivacyNote(env.isCoachScript)}
            </Text>
            <SwitchRow
              label="📝 Retour après le bilan du soir"
              value={settings.coachAfterBilan}
              onChange={coachAfterBilan => settings.update({ coachAfterBilan })}
            />
            <Text style={styles.muted}>
              {bilanReactionNote(env.isCoachScript)}
            </Text>
            <SwitchRow
              label="🧠 Mémoire du coach"
              value={settings.coachMemory}
              onChange={coachMemory => settings.update({ coachMemory })}
            />
            <Text style={styles.muted}>{MEMORY_NOTE}</Text>
            {memoryNotes.map((note, index) => (
              <Pressable
                key={note}
                accessibilityRole="button"
                accessibilityLabel={`Retirer la note : ${note}`}
                onPress={() => removeMemoryNote(index)}
              >
                <Text style={styles.note}>• {note}</Text>
              </Pressable>
            ))}
            {memoryNotes.length > 0 ? (
              <Button
                title="Effacer la mémoire"
                variant="ghost"
                onPress={clearMemory}
              />
            ) : null}
            <SwitchRow
              label="📅 Programme de demain choisi par le coach"
              value={settings.coachPlansTomorrow}
              onChange={coachPlansTomorrow =>
                settings.update({ coachPlansTomorrow })
              }
            />
            <Text style={styles.muted}>{PLAN_NOTE}</Text>
            <SwitchRow
              label="📚 Enrichir la bibliothèque"
              value={settings.libraryEnrichment}
              onChange={libraryEnrichment =>
                settings.update({ libraryEnrichment })
              }
            />
            <Text style={styles.muted}>{LIBRARY_NOTE}</Text>
            <Text style={styles.muted}>
              Bibliothèque : {allVerses().length} versets,{' '}
              {allPhilosophy().length} lectures, dont {addedCount} ajouts
              vérifiés.
            </Text>
            {canListen ? (
              <>
                <Text style={styles.label}>🎤 Voix</Text>
                <Text style={styles.muted}>{voicePrivacyNote(onDevice)}</Text>
              </>
            ) : null}
          </>
        ) : (
          <Text style={styles.muted}>{UNAVAILABLE}</Text>
        )}
      </Card>

      <Card style={styles.card}>
        <Text style={styles.h3}>En cas de détresse</Text>
        <Text style={styles.muted}>
          Choisis une personne de confiance ou un service d'écoute. Un bouton
          pour l'appeler apparaît sous le message d'aide du coach et du bilan.
        </Text>
        <Input
          label="Personne ou service"
          placeholder="Ex. ma sœur, mon médecin"
          value={helpName}
          onChangeText={setHelpName}
          onBlur={() => settings.update({ helpName: helpName.trim() })}
        />
        <Input
          label="Numéro"
          value={helpPhone}
          onChangeText={setHelpPhone}
          onBlur={() => settings.update({ helpPhone: helpPhone.trim() })}
          keyboardType="phone-pad"
        />
        <Text style={styles.label}>Services d'écoute</Text>
        <View style={styles.wrapRow}>
          {HELP_PRESETS.map(preset => (
            <Chip
              key={preset.phone}
              label={preset.label}
              selected={settings.helpPhone === preset.phone}
              onPress={() => {
                setHelpName(preset.name);
                setHelpPhone(preset.phone);
                settings.update({
                  helpName: preset.name,
                  helpPhone: preset.phone,
                });
              }}
            />
          ))}
        </View>
        <HelpCallButton />
      </Card>

      <Text style={[styles.muted, styles.center]}>
        Cet outil d'introspection ne remplace pas un accompagnement médical ou
        psychologique. En cas de détresse, contacte un professionnel de santé ou
        les services d'urgence de ton pays.
      </Text>
    </Screen>
  );
}

function SwitchRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  return (
    <View style={styles.between}>
      <Text style={styles.label}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.border }}
      />
    </View>
  );
}

function ReminderEditor({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ReminderTime;
  onChange: (v: ReminderTime) => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  return (
    <View style={styles.reminder}>
      <SwitchRow
        label={label}
        value={value.enabled}
        onChange={enabled => onChange({ ...value, enabled })}
      />
      {value.enabled ? (
        <TimeStepper
          hour={value.hour}
          minute={value.minute}
          onChange={(hour, minute) => onChange({ ...value, hour, minute })}
        />
      ) : null}
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    card: { gap: spacing.md },
    list: { gap: spacing.sm },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    reminder: { gap: spacing.sm },
    h3: typography.h3,
    label: { ...typography.label, flexShrink: 1 },
    muted: typography.bodySmall,
    note: typography.body,
    center: { textAlign: 'center' },
    between: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.sm,
    },
  });
}
