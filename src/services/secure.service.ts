import * as Keychain from 'react-native-keychain';

const LOCK_SERVICE = 'psycho-mobile-lock';
const PROMPT = {
  title: 'Déverrouiller ton carnet',
  cancel: 'Annuler',
};

/** Le téléphone a un verrouillage d'écran (empreinte, visage, code ou schéma). */
export async function canLock(): Promise<boolean> {
  try {
    if (await Keychain.isPasscodeAuthAvailable()) return true;
    return (await Keychain.getSupportedBiometryType()) != null;
  } catch {
    return false;
  }
}

/** Crée le secret protégé par le verrouillage du téléphone. Renvoie false si l'utilisateur annule. */
export async function enableLock(): Promise<boolean> {
  try {
    const result = await Keychain.setGenericPassword('lock', '1', {
      service: LOCK_SERVICE,
      accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      authenticationPrompt: PROMPT,
    });
    return result !== false;
  } catch {
    return false;
  }
}

export async function disableLock(): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: LOCK_SERVICE });
  } catch {
    // Rien à effacer.
  }
}

export type UnlockResult = 'unlocked' | 'refused' | 'unavailable';

/**
 * Demande l'empreinte ou le code du téléphone.
 * « unavailable » : le téléphone n'a plus de verrouillage d'écran, ou le secret a disparu ;
 * l'app ne peut alors plus rien vérifier et ne doit pas enfermer son utilisateur dehors.
 */
export async function unlock(): Promise<UnlockResult> {
  if (!(await canLock())) return 'unavailable';
  try {
    const found = await Keychain.getGenericPassword({
      service: LOCK_SERVICE,
      accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY_OR_DEVICE_PASSCODE,
      authenticationPrompt: PROMPT,
    });
    return found ? 'unlocked' : 'unavailable';
  } catch {
    return 'refused';
  }
}

// ---------- Secrets simples (sans demande d'empreinte) ----------

export async function saveSecret(
  service: string,
  value: string,
): Promise<void> {
  await Keychain.setGenericPassword('secret', value, {
    service,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function readSecret(service: string): Promise<string | null> {
  try {
    const found = await Keychain.getGenericPassword({ service });
    return found ? found.password : null;
  } catch {
    return null;
  }
}

export async function clearSecret(service: string): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service });
  } catch {
    // Rien à effacer.
  }
}
