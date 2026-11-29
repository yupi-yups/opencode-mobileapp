import * as Clipboard from "expo-clipboard";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { C, mono, R } from "./theme";

// Si algo falla, en vez de cerrar la app mostramos el error en pantalla
// para que se pueda copiar y enviar.

type Err = { message: string; stack?: string };
let current: Err | null = null;
const listeners = new Set<() => void>();

export function reportError(e: unknown) {
  const err = e && typeof e === "object" && "message" in e ? (e as Err) : { message: String(e) };
  current = { message: String(err.message), stack: err.stack };
  listeners.forEach((l) => l());
}

export function clearError() {
  current = null;
  listeners.forEach((l) => l());
}

// Reemplaza el manejador de errores de React Native, que cierra la app.
export function installGlobalErrorHandler() {
  const g = globalThis as any;
  if (!g.ErrorUtils?.setGlobalHandler) return;
  g.ErrorUtils.setGlobalHandler((e: unknown) => {
    console.error(e);
    reportError(e);
  });
}

export function useCurrentError() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return current;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    reportError({ message: error?.message ?? String(error), stack: (error?.stack ?? "") + "\n\nComponentes:" + (info.componentStack ?? "") } as Error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function ErrorScreen({ error, onRetry }: { error: Err; onRetry: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `${error.message}\n\n${error.stack ?? ""}`;
  return (
    <View style={s.wrap}>
      <Text style={s.title}>Algo falló</Text>
      <Text style={s.lead}>La app encontró un error. Copia el detalle y envíalo para poder arreglarlo.</Text>
      <ScrollView style={s.box} contentContainerStyle={{ padding: 12 }}>
        <Text style={s.msg} selectable>
          {error.message}
        </Text>
        <Text style={s.stack} selectable>
          {error.stack}
        </Text>
      </ScrollView>
      <Pressable
        style={[s.btn, { backgroundColor: C.text }]}
        onPress={async () => {
          await Clipboard.setStringAsync(text);
          setCopied(true);
        }}
      >
        <Text style={[s.btnTxt, { color: "#111" }]}>{copied ? "Copiado" : "Copiar detalle"}</Text>
      </Pressable>
      <Pressable style={s.btn} onPress={onRetry}>
        <Text style={s.btnTxt}>Volver a la app</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, padding: 20, paddingTop: 70 },
  title: { color: C.text, fontSize: 24, fontWeight: "700" },
  lead: { color: C.muted, fontSize: 15, marginTop: 6, marginBottom: 16, lineHeight: 21 },
  box: { flex: 1, backgroundColor: C.surface, borderRadius: R.md, borderWidth: 1, borderColor: C.border, marginBottom: 14 },
  msg: { color: C.danger, fontSize: 14, fontWeight: "600", marginBottom: 10 },
  stack: { color: C.textSoft, fontSize: 11, fontFamily: mono, lineHeight: 16 },
  btn: { height: 48, borderRadius: R.pill, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.border, marginBottom: 10 },
  btnTxt: { color: C.text, fontSize: 16, fontWeight: "600" },
});
