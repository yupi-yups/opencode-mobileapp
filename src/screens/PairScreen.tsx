import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Field } from "../components/ui";
import { decodePairingCode, findPairingCode, normalizeUrl } from "../pairing";
import { pair } from "../store";
import { C, R } from "../theme";

function Step({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  return (
    <View style={s.step}>
      <View style={s.stepNum}>
        <Text style={s.stepNumTxt}>{n}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.stepTitle}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

export function PairScreen() {
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState(false);
  const [url, setUrl] = useState("");
  const [user, setUser] = useState("opencode");
  const [pass, setPass] = useState("");
  const tried = useRef<string | null>(null);

  const link = useCallback(async (text: string) => {
    setError(null);
    setBusy(true);
    try {
      await pair(decodePairingCode(text));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  // Al volver desde Telegram, si en el portapapeles hay un código, se usa solo.
  const checkClipboard = useCallback(async () => {
    try {
      if (!(await Clipboard.hasStringAsync())) return;
      const text = await Clipboard.getStringAsync();
      const found = findPairingCode(text);
      if (found && found !== tried.current) {
        tried.current = found;
        setCode(found);
        link(found);
      }
    } catch {}
  }, [link]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") checkClipboard();
    });
    return () => sub.remove();
  }, [checkClipboard]);

  const paste = async () => {
    const text = await Clipboard.getStringAsync();
    const found = findPairingCode(text);
    if (!found) {
      setError("En el portapapeles no hay un código de vinculación. Copia el mensaje que te envió el bot.");
      return;
    }
    setCode(found);
    link(found);
  };

  const connectManual = async () => {
    setError(null);
    setBusy(true);
    try {
      await pair({ url: normalizeUrl(url), username: user.trim() || "opencode", password: pass });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <ScrollView contentContainerStyle={[s.wrap, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 30 }]} keyboardShouldPersistTaps="handled">
        <View style={s.logo}>
          <Ionicons name="code-slash" size={30} color={C.accent} />
        </View>
        <Text style={s.h1}>Conecta tu opencode</Text>
        <Text style={s.lead}>Tu bot de Telegram le entrega a esta app los datos para conectarse con opencode en tu computador.</Text>

        {!manual ? (
          <>
            <View style={s.card}>
              <Step n={1} title="Abre tu bot de opencode en Telegram">
                <Pressable style={s.inlineBtn} onPress={() => Linking.openURL("tg://").catch(() => Linking.openURL("https://t.me"))}>
                  <Ionicons name="paper-plane" size={15} color={C.accent} />
                  <Text style={s.inlineBtnTxt}>Abrir Telegram</Text>
                </Pressable>
              </Step>
              <Step n={2} title="Envíale el comando /vincular" />
              <Step n={3} title="Copia el código que te responde y vuelve aquí">
                <Text style={s.hint}>Empieza con OCM1-. Si lo copias, la app lo detecta sola al volver.</Text>
              </Step>
            </View>

            <Field value={code} onChangeText={setCode} placeholder="Pega aquí el código OCM1-…" multiline style={{ minHeight: 56 }} />
            {error && <Text style={s.error}>{error}</Text>}
            <Button title={code.trim() ? "Vincular" : "Pegar código"} icon={code.trim() ? "link" : "clipboard-outline"} loading={busy} onPress={() => (code.trim() ? link(code) : paste())} />
            <Pressable onPress={() => setManual(true)} style={s.switch}>
              <Text style={s.switchTxt}>Conectar sin Telegram</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={s.card}>
              <Field label="Dirección del servidor" value={url} onChangeText={setUrl} placeholder="http://100.x.x.x:4096" keyboardType="url" />
              <Field label="Usuario" value={user} onChangeText={setUser} placeholder="opencode" />
              <Field label="Contraseña" value={pass} onChangeText={setPass} placeholder="OPENCODE_SERVER_PASSWORD" secureTextEntry />
            </View>
            {error && <Text style={s.error}>{error}</Text>}
            <Button title="Conectar" icon="link" loading={busy} disabled={!url.trim()} onPress={connectManual} />
            <Pressable onPress={() => setManual(false)} style={s.switch}>
              <Text style={s.switchTxt}>Vincular con Telegram</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: 22 },
  logo: { width: 62, height: 62, borderRadius: 20, backgroundColor: C.accentSoft, alignItems: "center", justifyContent: "center", marginBottom: 22 },
  h1: { color: C.text, fontSize: 28, fontWeight: "700", letterSpacing: -0.5 },
  lead: { color: C.muted, fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 24 },
  card: { backgroundColor: C.surface, borderRadius: R.lg, borderWidth: 1, borderColor: C.border, padding: 16, marginBottom: 16, gap: 16 },
  step: { flexDirection: "row", gap: 12 },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.elevated, alignItems: "center", justifyContent: "center" },
  stepNumTxt: { color: C.text, fontWeight: "700", fontSize: 13 },
  stepTitle: { color: C.text, fontSize: 15, lineHeight: 26 },
  hint: { color: C.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  inlineBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 8, backgroundColor: C.accentSoft, paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill },
  inlineBtnTxt: { color: C.accent, fontWeight: "600", fontSize: 14 },
  error: { color: C.danger, fontSize: 14, lineHeight: 20, marginBottom: 12 },
  switch: { alignSelf: "center", padding: 14, marginTop: 6 },
  switchTxt: { color: C.muted, fontSize: 14, textDecorationLine: "underline" },
});
