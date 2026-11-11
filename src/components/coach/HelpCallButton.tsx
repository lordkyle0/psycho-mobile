import React from 'react';
import { Linking } from 'react-native';
import { Button } from '@/components/ui/Button';
import { helpCallLabel, telUrl } from '@/content/coach';
import { useSettingsStore } from '@/stores/settings.store';

/** Appelle la personne ou le service choisi dans Réglages. N'affiche rien tant qu'aucun numéro n'est renseigné. */
export function HelpCallButton() {
  const name = useSettingsStore(s => s.helpName);
  const phone = useSettingsStore(s => s.helpPhone);
  const url = telUrl(phone);
  if (!url) return null;
  return (
    <Button
      title={helpCallLabel(name, phone)}
      variant="danger"
      onPress={() => Linking.openURL(url).catch(() => undefined)}
    />
  );
}
