import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Enregistre l'état du jour et redessine le widget de l'écran d'accueil. */
  update(
    date: string,
    streak: number,
    focus: string,
    morningDone: boolean,
    eveningDone: boolean,
  ): void;
}

// Absent sur iOS et dans les anciens APK : le widget n'est alors simplement pas mis à jour.
export default TurboModuleRegistry.get<Spec>('TodayWidget');
