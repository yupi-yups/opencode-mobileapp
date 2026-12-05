import React, { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture, useExclusiveGestures } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

const MAX = 8;
const DOUBLE_TAP = 2.5;
const SPRING = { damping: 20, stiffness: 220, mass: 0.6 };

// Imagen con zoom de dos dedos, arrastre libre (también en diagonal), doble toque para
// acercar o volver, y deslizar hacia abajo para cerrar cuando no hay zoom.
export function ZoomableImage({ uri, onClose, onTap }: { uri: string; onClose: () => void; onTap?: () => void }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const W = useSharedValue(1);
  const H = useSharedValue(1);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const dismiss = useSharedValue(0); // arrastre hacia abajo para cerrar (solo sin zoom)

  // Mantiene la imagen dentro de la pantalla según el zoom actual.
  const clamp = () => {
    "worklet";
    const s = scale.value;
    if (s <= 1) {
      scale.value = withSpring(1, SPRING);
      tx.value = withSpring(0, SPRING);
      ty.value = withSpring(0, SPRING);
      return;
    }
    if (s > MAX) scale.value = withSpring(MAX, SPRING);
    const maxX = (W.value * Math.min(s, MAX) - W.value) / 2;
    const maxY = (H.value * Math.min(s, MAX) - H.value) / 2;
    if (tx.value > maxX) tx.value = withSpring(maxX, SPRING);
    if (tx.value < -maxX) tx.value = withSpring(-maxX, SPRING);
    if (ty.value > maxY) ty.value = withSpring(maxY, SPRING);
    if (ty.value < -maxY) ty.value = withSpring(-maxY, SPRING);
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      "worklet";
      const k = e.scaleChange;
      const next = scale.value * k;
      if (next < 0.5 || next > MAX * 1.5) return;
      // El zoom se hace alrededor del punto entre los dedos.
      const fx = e.focalX - W.value / 2;
      const fy = e.focalY - H.value / 2;
      tx.value = fx - (fx - tx.value) * k;
      ty.value = fy - (fy - ty.value) * k;
      scale.value = next;
    },
    onDeactivate: () => {
      "worklet";
      clamp();
    },
  });

  const pan = usePanGesture({
    averageTouches: true,
    onUpdate: (e) => {
      "worklet";
      if (scale.value > 1.01) {
        tx.value += e.changeX;
        ty.value += e.changeY;
      } else if (e.numberOfPointers === 1) {
        dismiss.value = Math.max(0, dismiss.value + e.changeY);
      }
    },
    onDeactivate: (e) => {
      "worklet";
      if (scale.value <= 1.01 && dismiss.value > 0) {
        if (dismiss.value > 140 || e.velocityY > 900) {
          dismiss.value = withTiming(H.value, { duration: 160 });
          runOnJS(onClose)();
        } else dismiss.value = withSpring(0, SPRING);
        return;
      }
      clamp();
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      "worklet";
      if (e.canceled) return;
      if (scale.value > 1.05) {
        scale.value = withTiming(1, { duration: 220 });
        tx.value = withTiming(0, { duration: 220 });
        ty.value = withTiming(0, { duration: 220 });
      } else {
        // Acerca justo donde tocaste.
        const px = e.x - W.value / 2;
        const py = e.y - H.value / 2;
        const maxX = (W.value * DOUBLE_TAP - W.value) / 2;
        const maxY = (H.value * DOUBLE_TAP - H.value) / 2;
        scale.value = withTiming(DOUBLE_TAP, { duration: 220 });
        tx.value = withTiming(Math.max(-maxX, Math.min(maxX, -px * (DOUBLE_TAP - 1))), { duration: 220 });
        ty.value = withTiming(Math.max(-maxY, Math.min(maxY, -py * (DOUBLE_TAP - 1))), { duration: 220 });
      }
    },
  });

  const singleTap = useTapGesture({
    onDeactivate: (e) => {
      "worklet";
      if (!e.canceled && onTap) runOnJS(onTap)();
    },
  });

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const gesture = useSimultaneousGestures(pinch, pan, taps);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value + dismiss.value }, { scale: scale.value }],
    opacity: 1 - Math.min(0.6, dismiss.value / 600),
  }));

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        W.value = width;
        H.value = height;
        setSize({ w: width, h: height });
      }}
    >
      <GestureDetector gesture={gesture}>
        <Animated.View style={[StyleSheet.absoluteFill, style]}>
          {/* Se dibuja solo cuando ya se conoce el tamaño de la pantalla: si Android la
              decodifica antes (a 1×1 píxel) queda borrosa. "none" = resolución completa,
              para que siga nítida al hacer zoom. */}
          {size.w > 1 && (
            <Image source={{ uri }} resizeMode="contain" resizeMethod="none" style={{ width: size.w, height: size.h }} />
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
