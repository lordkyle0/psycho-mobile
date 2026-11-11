import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Ouvre « Enregistrer sous » d'Android. Renvoie false si la personne annule. */
  save(fileName: string, content: string): Promise<boolean>;
  /** Ouvre le sélecteur de fichiers d'Android. Renvoie null si la personne annule. */
  open(): Promise<string | null>;
}

// Absent sur iOS et dans les anciens APK : l'app masque alors la sauvegarde.
export default TurboModuleRegistry.get<Spec>('BackupFile');
