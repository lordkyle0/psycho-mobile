import { Alert, Platform, ToastAndroid } from 'react-native';

/** Appui long : rappelle le rôle d'un bouton ou d'une icône. */
export function showHint(label: string | undefined): void {
  if (!label) return;
  if (Platform.OS === 'android') ToastAndroid.show(label, ToastAndroid.SHORT);
  else Alert.alert(label);
}
