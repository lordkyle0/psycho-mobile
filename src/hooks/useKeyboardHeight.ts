import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Edge-to-edge : Android ne redimensionne plus la fenêtre, adjustResize est sans effet.
 * La hauteur renvoyée ne compte pas la barre de navigation du téléphone.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const showSub = Keyboard.addListener('keyboardDidShow', event =>
      setHeight(event.endCoordinates.height),
    );
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}
