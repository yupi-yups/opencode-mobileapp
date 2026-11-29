import React from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, R } from "../theme";

// Panel que sube desde abajo, como en las apps de IA.
export function Sheet({
  visible,
  onClose,
  title,
  children,
  tall,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  tall?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 12 }, tall && { height: "82%" }]}>
          <View style={s.grip} />
          {title ? <Text style={s.title}>{title}</Text> : null}
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: C.overlay },
  sheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: R.xl,
    borderTopRightRadius: R.xl,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: "88%",
    borderTopWidth: 1,
    borderColor: C.border,
  },
  grip: { alignSelf: "center", width: 38, height: 4, borderRadius: 2, backgroundColor: C.borderStrong, marginBottom: 12 },
  title: { color: C.text, fontSize: 17, fontWeight: "700", marginBottom: 12, paddingHorizontal: 4 },
});
