import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { C, R } from "../theme";

export function Button({
  title,
  onPress,
  kind = "primary",
  icon,
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
}) {
  const fg = kind === "primary" ? "#111" : kind === "danger" ? C.danger : C.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        kind === "primary" && { backgroundColor: C.text },
        kind === "secondary" && { backgroundColor: C.elevated, borderWidth: 1, borderColor: C.border },
        kind === "danger" && { backgroundColor: C.dangerSoft },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[s.btnTxt, { color: fg }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={C.faint} style={[s.input, style]} autoCapitalize="none" autoCorrect={false} {...rest} />
    </View>
  );
}

export function Row({
  icon,
  title,
  subtitle,
  onPress,
  onLongPress,
  right,
  active,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  right?: React.ReactNode;
  active?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [s.row, active && { backgroundColor: C.elevated }, pressed && { backgroundColor: C.elevated }]}
    >
      {icon && <Ionicons name={icon} size={18} color={active ? C.text : C.muted} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.rowTitle, active && { color: C.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.rowSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: {
    height: 50,
    borderRadius: R.pill,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
  },
  btnTxt: { fontSize: 16, fontWeight: "600" },
  label: { color: C.muted, fontSize: 13, marginBottom: 6, marginLeft: 2 },
  input: {
    backgroundColor: C.input,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.md,
    color: C.text,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderRadius: R.md },
  rowTitle: { color: C.textSoft, fontSize: 15 },
  rowSub: { color: C.faint, fontSize: 12, marginTop: 2 },
});
