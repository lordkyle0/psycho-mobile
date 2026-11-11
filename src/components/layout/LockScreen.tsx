import React, { useEffect, useMemo } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { useLockStore } from '@/stores/lock.store';
import { useTheme } from '@/theme/ThemeContext';
import { spacing } from '@/theme';

/** Recouvre toute l'app tant que l'empreinte ou le code du téléphone n'a pas été donné. */
export function LockScreen() {
  const { colors, typography } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, typography),
    [colors, typography],
  );
  const asking = useLockStore(s => s.asking);
  const ask = useLockStore(s => s.ask);

  useEffect(() => {
    Keyboard.dismiss();
    ask();
  }, [ask]);

  return (
    <View style={styles.cover} accessibilityViewIsModal>
      <Text style={styles.icon}>🔒</Text>
      <Text style={styles.title}>Carnet verrouillé</Text>
      <Text style={styles.text}>
        Utilise ton empreinte ou le code de ton téléphone pour l'ouvrir.
      </Text>
      <Button title="Déverrouiller" onPress={ask} disabled={asking} />
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  typography: ReturnType<typeof useTheme>['typography'],
) {
  return StyleSheet.create({
    cover: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.backgroundSecondary,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      padding: spacing.xl,
    },
    icon: { fontSize: 48 },
    title: typography.h2,
    text: { ...typography.bodySmall, textAlign: 'center' },
  });
}
