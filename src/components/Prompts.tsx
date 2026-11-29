import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { replyPermission, replyQuestion } from "../store";
import { C, mono, R } from "../theme";
import type { PermissionRequest, QuestionRequest } from "../types";

const PERM_LABEL: Record<string, string> = {
  bash: "ejecutar un comando",
  edit: "editar archivos",
  write: "crear o sobrescribir archivos",
  read: "leer archivos",
  webfetch: "abrir una página web",
  external_directory: "trabajar fuera de la carpeta del proyecto",
  doom_loop: "seguir repitiendo la misma acción",
};

export function PermissionCard({ p }: { p: PermissionRequest }) {
  const detail =
    (p.metadata?.command as string) || (p.metadata?.filePath as string) || (p.metadata?.url as string) || p.patterns?.join(", ") || "";
  return (
    <View style={s.card}>
      <View style={s.head}>
        <Ionicons name="shield-checkmark-outline" size={18} color={C.accent} />
        <Text style={s.title}>opencode quiere {PERM_LABEL[p.permission] ?? p.permission}</Text>
      </View>
      {!!detail && (
        <Text style={s.detail} numberOfLines={6}>
          {detail}
        </Text>
      )}
      <View style={s.actions}>
        <Pressable style={[s.btn, s.btnPrimary]} onPress={() => replyPermission(p, "once")}>
          <Text style={[s.btnTxt, { color: "#111" }]}>Permitir</Text>
        </Pressable>
        <Pressable style={s.btn} onPress={() => replyPermission(p, "always")}>
          <Text style={s.btnTxt}>Siempre</Text>
        </Pressable>
        <Pressable style={s.btn} onPress={() => replyPermission(p, "reject")}>
          <Text style={[s.btnTxt, { color: C.danger }]}>Rechazar</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function QuestionCard({ q }: { q: QuestionRequest }) {
  const [sel, setSel] = useState<string[][]>(q.questions.map(() => []));
  const [custom, setCustom] = useState<string[]>(q.questions.map(() => ""));
  const toggle = (qi: number, label: string, multiple?: boolean) =>
    setSel((cur) => {
      const next = [...cur];
      const has = next[qi].includes(label);
      next[qi] = multiple ? (has ? next[qi].filter((l) => l !== label) : [...next[qi], label]) : has ? [] : [label];
      return next;
    });
  const answers = sel.map((a, i) => (custom[i].trim() ? [...a, custom[i].trim()] : a));
  const ready = answers.every((a) => a.length > 0);
  return (
    <View style={s.card}>
      {q.questions.map((qq, qi) => (
        <View key={qi} style={{ marginBottom: 10 }}>
          <View style={s.head}>
            <Ionicons name="help-circle-outline" size={18} color={C.accent} />
            <Text style={s.title}>{qq.question}</Text>
          </View>
          {qq.options.map((o) => {
            const on = sel[qi].includes(o.label);
            return (
              <Pressable key={o.label} onPress={() => toggle(qi, o.label, qq.multiple)} style={[s.opt, on && s.optOn]}>
                <Ionicons name={on ? (qq.multiple ? "checkbox" : "radio-button-on") : qq.multiple ? "square-outline" : "radio-button-off"} size={18} color={on ? C.accent : C.faint} />
                <View style={{ flex: 1 }}>
                  <Text style={s.optLabel}>{o.label}</Text>
                  {!!o.description && <Text style={s.optDesc}>{o.description}</Text>}
                </View>
              </Pressable>
            );
          })}
          {qq.custom !== false && (
            <TextInput
              value={custom[qi]}
              onChangeText={(t) => setCustom((c) => c.map((x, i) => (i === qi ? t : x)))}
              placeholder="Otra respuesta…"
              placeholderTextColor={C.faint}
              style={s.customInput}
            />
          )}
        </View>
      ))}
      <View style={s.actions}>
        <Pressable style={[s.btn, s.btnPrimary, !ready && { opacity: 0.5 }]} disabled={!ready} onPress={() => replyQuestion(q, answers)}>
          <Text style={[s.btnTxt, { color: "#111" }]}>Responder</Text>
        </Pressable>
        <Pressable style={s.btn} onPress={() => replyQuestion(q, null)}>
          <Text style={s.btnTxt}>Omitir</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, borderRadius: R.lg, padding: 14, marginBottom: 10 },
  head: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginBottom: 8 },
  title: { color: C.text, fontSize: 15, fontWeight: "600", flex: 1, lineHeight: 21 },
  detail: { fontFamily: mono, fontSize: 12, color: C.textSoft, backgroundColor: C.codeBg, borderRadius: R.sm, padding: 10, marginBottom: 10 },
  actions: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, height: 40, borderRadius: R.pill, borderWidth: 1, borderColor: C.border, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: C.text, borderColor: C.text },
  btnTxt: { color: C.text, fontWeight: "600", fontSize: 14 },
  opt: { flexDirection: "row", gap: 10, alignItems: "center", padding: 10, borderRadius: R.md, borderWidth: 1, borderColor: C.border, marginBottom: 6 },
  optOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  optLabel: { color: C.text, fontSize: 14 },
  optDesc: { color: C.muted, fontSize: 12, marginTop: 2 },
  customInput: { color: C.text, borderWidth: 1, borderColor: C.border, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
});
