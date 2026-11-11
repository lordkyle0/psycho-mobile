import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';

/** Valeur de 0 à 1 en boucle tant que `active`, figée si le téléphone limite les animations. */
export function useLoop(
  active: boolean,
  duration: number,
  easing: (value: number) => number = Easing.linear,
): Animated.Value {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let loop: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (stopped) return;
      if (reduced) {
        progress.setValue(0.4);
        return;
      }
      loop = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration,
          easing,
          useNativeDriver: true,
        }),
      );
      loop.start();
    });
    return () => {
      stopped = true;
      loop?.stop();
      progress.setValue(0);
    };
  }, [active, duration, easing, progress]);

  return progress;
}
