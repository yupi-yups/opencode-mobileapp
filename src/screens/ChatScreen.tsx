import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addQuoteListener } from "../../modules/selectable-text";
import { CdSheet, HistoryPanel, MessageActions, plainText, quote, RevertBanner, RightEdgeSwipe } from "../components/ChatExtras";
import { DrawerContent } from "../components/Drawer";
import { MessageItem } from "../components/MessageItem";
import { ContextBadge, ContextSheet, handleSlash, SlashMenu } from "../components/Commands";
import { ModelPicker, modelName, variantLabel } from "../components/ModelPicker";
import { baseName, displayTitle, ProjectSheet } from "../components/ProjectSheet";
import { PermissionCard, QuestionCard } from "../components/Prompts";
import { abort, newChat, onQuote, restartOpencode, send, useStore } from "../store";
import { C, R } from "../theme";
import type { Message } from "../types";
import { SettingsSheet } from "./SettingsSheet";

const DRAWER_W = Math.min(Dimensions.get("window").width * 0.84, 360);

function TypingDots() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={s.typing}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={[
            s.typingDot,
            {
              opacity: v.interpolate({
                inputRange: [0, (i + 0.5) / 4, (i + 1.5) / 4, 1],
                outputRange: [0.25, 1, 0.25, 0.25],
                extrapolate: "clamp",
              }),
            },
          ]}
        />
      ))}
    </View>
  );
}

function hasVisibleContent(m?: Message) {
  if (!m || m.info.role !== "assistant") return false;
  return m.parts.some((p) => (p.type === "text" && p.text?.trim()) || p.type === "tool" || (p.type === "reasoning" && p.text?.trim()));
}

const SUGGESTIONS = ["Explícame la estructura de este proyecto", "Busca errores y propón arreglos", "Crea un README para este proyecto"];

export function ChatScreen() {
  const insets = useSafeAreaInsets();
  const sessionId = useStore((s) => s.sessionId);
  const session = useStore((s) => (s.sessionId ? s.sessions[s.sessionId] : undefined));
  const messages = useStore((s) => (s.sessionId ? s.messages[s.sessionId] : undefined));
  const loading = useStore((s) => (s.sessionId ? s.loadingMessages[s.sessionId] : false));
  const status = useStore((s) => (s.sessionId ? s.status[s.sessionId] : undefined));
  const error = useStore((s) => (s.sessionId ? s.errors[s.sessionId] : undefined));
  const directory = useStore((s) => s.directory);
  const providers = useStore((s) => s.providers);
  const model = useStore((s) => s.model);
  const agent = useStore((s) => s.agent);
  const online = useStore((s) => s.online);
  const allPerms = useStore((s) => s.permissions);
  const allQs = useStore((s) => s.questions);
  const toast = useStore((s) => s.toast);
  const restarting = useStore((s) => !!s.restarting);

  const [text, setText] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [models, setModels] = useState(false);
  const [projects, setProjects] = useState(false);
  const [settings, setSettings] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cdOpen, setCdOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const inputRef = useRef<any>(null);
  const appendQuote = (q: string) => {
    setText((t) => (t.trim() ? t.replace(/\s*$/, "\n\n") : "") + q);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  // "Citar" desde el menú de selección de Android o desde el botón bajo cada respuesta.
  useEffect(() => {
    const a = addQuoteListener((t) => appendQuote(quote(t)));
    const b = onQuote((t) => appendQuote(quote(plainText(t))));
    return () => {
      a.remove();
      b();
    };
  }, []);
  const anim = useRef(new Animated.Value(0)).current;

  const busy = status === "busy" || status === "retry";
  const perms = useMemo(() => Object.values(allPerms).filter((p) => p.sessionID === sessionId), [allPerms, sessionId]);
  const qs = useMemo(() => Object.values(allQs).filter((q) => q.sessionID === sessionId), [allQs, sessionId]);
  // Si hay un "revertir" pendiente, se ocultan ese mensaje y los siguientes.
  const revertIdx = session?.revert?.messageID && messages ? messages.findIndex((m) => m.info.id === session.revert!.messageID) : -1;
  const visibleMsgs = useMemo(() => (messages && revertIdx >= 0 ? messages.slice(0, revertIdx) : messages), [messages, revertIdx]);
  const hiddenCount = messages && revertIdx >= 0 ? messages.slice(revertIdx).filter((m) => m.info.role === "user").length : 0;
  const reversed = useMemo(() => (visibleMsgs ? [...visibleMsgs].reverse() : []), [visibleMsgs]);
  const last = visibleMsgs?.[visibleMsgs.length - 1];

  useEffect(() => {
    if (actionMsg) setHistoryOpen(false);
  }, [actionMsg]);

  const jumpTo = (m: Message) => {
    setHistoryOpen(false);
    const index = reversed.findIndex((x) => x.info.id === m.info.id);
    if (index < 0) return;
    setHighlightId(m.info.id);
    setTimeout(() => setHighlightId((h) => (h === m.info.id ? null : h)), 1800);
    listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
  };
  const showTyping = busy && !hasVisibleContent(last);

  useEffect(() => {
    Animated.timing(anim, { toValue: drawer ? 1 : 0, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [drawer, anim]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (drawer) {
        setDrawer(false);
        return true;
      }
      if (historyOpen) {
        setHistoryOpen(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [drawer, historyOpen]);

  const slashHandlers = {
    openModels: () => setModels(true),
    openContext: () => setContextOpen(true),
    openCd: () => setCdOpen(true),
    confirmRestart: () =>
      Alert.alert(
        "Reiniciar opencode",
        "Se reiniciará el servicio en el computador. Lo que opencode esté haciendo ahora se detendrá. La app se reconecta sola en unos segundos.",
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Reiniciar", style: "destructive", onPress: () => restartOpencode() },
        ],
      ),
  };

  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    if (t.startsWith("/") && handleSlash(t, slashHandlers)) {
      setText("");
      return;
    }
    if (busy) return;
    setText("");
    try {
      await send(t);
    } catch {
      setText(t); // se devuelve el texto si no se pudo enviar
    }
  };

  const agentLabel = agent === "plan" ? "Planificar" : agent === "build" ? "Construir" : agent;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={[s.header, { paddingTop: insets.top + 6 }]}>
          <Pressable testID="btn-menu" hitSlop={10} onPress={() => setDrawer(true)} style={s.iconBtn}>
            <Ionicons name="menu" size={24} color={C.text} />
          </Pressable>
          <Pressable testID="btn-project" style={s.headerMid} onPress={() => setProjects(true)}>
            <Text style={s.headerTitle} numberOfLines={1}>
              {session ? displayTitle(session.title) : "Nueva conversación"}
            </Text>
            <View style={s.headerSubRow}>
              {!online && <View style={[s.dot, { backgroundColor: C.faint }]} />}
              <Text style={s.headerSub} numberOfLines={1}>
                {directory ? baseName(directory) : "Elegir proyecto"}
              </Text>
              <Ionicons name="chevron-down" size={12} color={C.faint} />
            </View>
          </Pressable>
          {!!sessionId && (
            <Pressable testID="btn-history" hitSlop={6} onPress={() => setHistoryOpen(true)} style={s.iconBtnSm}>
              <Ionicons name="time-outline" size={22} color={C.text} />
            </Pressable>
          )}
          <Pressable testID="btn-new" hitSlop={10} onPress={() => newChat()} style={s.iconBtn}>
            <Ionicons name="create-outline" size={23} color={C.text} />
          </Pressable>
        </View>

        {!sessionId ? (
          <View style={s.empty}>
            <Text style={s.hello}>¿En qué trabajamos hoy?</Text>
            <Text style={s.helloSub}>{directory ? `Proyecto: ${baseName(directory)}` : "Elige un proyecto para empezar"}</Text>
            <View style={s.suggestions}>
              {SUGGESTIONS.map((sug) => (
                <Pressable key={sug} style={s.suggestion} onPress={() => setText(sug)}>
                  <Text style={s.suggestionTxt}>{sug}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : loading && !messages ? (
          <View style={s.empty}>
            <ActivityIndicator color={C.muted} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={reversed}
            inverted
            keyExtractor={(m) => m.info.id}
            renderItem={({ item, index }) => (
              <MessageItem msg={item} live={busy && index === 0} onLongPress={setActionMsg} highlight={item.info.id === highlightId} />
            )}
            onScrollToIndexFailed={(info) => {
              listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
              setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.3, animated: true }), 250);
            }}
            contentContainerStyle={s.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View>
                {showTyping && <TypingDots />}
                {!!error && (
                  <View style={s.errorBox}>
                    <Ionicons name="alert-circle" size={16} color={C.danger} />
                    <Text style={s.errorTxt}>{error}</Text>
                  </View>
                )}
                {perms.map((p) => (
                  <PermissionCard key={p.id} p={p} />
                ))}
                {qs.map((q) => (
                  <QuestionCard key={q.id} q={q} />
                ))}
              </View>
            }
          />
        )}

        <View style={[s.composerWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {restarting && (
            <View style={s.restartBanner}>
              <ActivityIndicator size="small" color={C.accent} />
              <Text style={s.restartTxt}>Reiniciando opencode… la app se reconectará sola</Text>
            </View>
          )}
          {hiddenCount > 0 && <RevertBanner hidden={hiddenCount} />}
          <SlashMenu text={text} handlers={slashHandlers} onPick={(fill) => setText(fill ?? "")} />
          <View style={s.composer}>
            <TextInput
              ref={inputRef}
              testID="input"
              value={text}
              onChangeText={setText}
              placeholder="Escribe a opencode… ( / para comandos)"
              placeholderTextColor={C.faint}
              multiline
              style={s.input}
            />
            <View style={s.composerBar}>
              <Pressable testID="btn-model" style={s.chip} onPress={() => setModels(true)}>
                <Ionicons name="sparkles-outline" size={14} color={C.accent} />
                <Text style={s.chipTxt} numberOfLines={1}>
                  {modelName(providers, model)}
                </Text>
                {!!model?.variant && <Text style={s.chipAgent}>· {variantLabel(model.variant)}</Text>}
                <Text style={s.chipAgent}>· {agentLabel}</Text>
                <Ionicons name="chevron-down" size={13} color={C.faint} />
              </Pressable>
              <View style={{ flex: 1 }} />
              <ContextBadge onPress={() => setContextOpen(true)} />
              {busy && !text.trim().startsWith("/") ? (
                <Pressable testID="btn-stop" style={[s.send, { backgroundColor: C.text }]} onPress={abort}>
                  <View style={s.stopSquare} />
                </Pressable>
              ) : (
                <Pressable testID="btn-send" style={[s.send, { backgroundColor: text.trim() ? C.text : C.elevated }]} onPress={submit} disabled={!text.trim()}>
                  <Ionicons name="arrow-up" size={20} color={text.trim() ? "#111" : C.faint} />
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {toast && (
        <View style={[s.toast, { top: insets.top + 60 }]} pointerEvents="none">
          <Text style={s.toastTxt}>{toast}</Text>
        </View>
      )}

      {/* Menú lateral */}
      <Animated.View
        pointerEvents={drawer ? "auto" : "none"}
        style={[StyleSheet.absoluteFill, { backgroundColor: C.overlay, opacity: anim }]}
      >
        <Pressable style={{ flex: 1 }} onPress={() => setDrawer(false)} />
      </Animated.View>
      <Animated.View
        style={[s.drawer, { width: DRAWER_W, transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [-DRAWER_W, 0] }) }] }]}
      >
        <DrawerContent
          onClose={() => setDrawer(false)}
          onOpenProjects={() => setProjects(true)}
          onOpenSettings={() => setSettings(true)}
        />
      </Animated.View>

      {!!sessionId && !drawer && !historyOpen && (
        <RightEdgeSwipe onOpen={() => setHistoryOpen(true)} top={insets.top + 70} bottom={150} />
      )}
      <HistoryPanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        messages={visibleMsgs ?? []}
        onJump={jumpTo}
        onLongPress={(m) => {
          setHistoryOpen(false);
          setActionMsg(m);
        }}
      />
      <MessageActions
        msg={actionMsg}
        onClose={() => setActionMsg(null)}
        setComposer={setText}
        appendComposer={appendQuote}
      />
      <CdSheet visible={cdOpen} onClose={() => setCdOpen(false)} />
      <ModelPicker visible={models} onClose={() => setModels(false)} />
      <ContextSheet visible={contextOpen} onClose={() => setContextOpen(false)} />
      <ProjectSheet
        visible={projects}
        onClose={() => {
          setProjects(false);
          setDrawer(false);
        }}
      />
      <SettingsSheet visible={settings} onClose={() => setSettings(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconBtnSm: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
  headerMid: { flex: 1, alignItems: "center", paddingHorizontal: 6 },
  headerTitle: { color: C.text, fontSize: 16, fontWeight: "600" },
  headerSubRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  headerSub: { color: C.muted, fontSize: 12, maxWidth: 200 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  hello: { color: C.text, fontSize: 26, fontWeight: "600", textAlign: "center", letterSpacing: -0.4 },
  helloSub: { color: C.muted, fontSize: 14, marginTop: 8 },
  suggestions: { marginTop: 28, gap: 8, alignSelf: "stretch" },
  suggestion: { borderWidth: 1, borderColor: C.border, borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: C.surface },
  suggestionTxt: { color: C.textSoft, fontSize: 14 },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  typing: { flexDirection: "row", gap: 5, paddingVertical: 12, paddingLeft: 2 },
  typingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.textSoft },
  errorBox: { flexDirection: "row", gap: 8, backgroundColor: C.dangerSoft, borderRadius: R.md, padding: 12, marginBottom: 10, alignItems: "flex-start" },
  errorTxt: { color: C.danger, fontSize: 14, flex: 1, lineHeight: 20 },
  restartBanner: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.accentSoft, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
  restartTxt: { color: C.textSoft, fontSize: 13, flex: 1 },
  composerWrap: { paddingHorizontal: 12, paddingTop: 6, backgroundColor: C.bg },
  composer: { backgroundColor: C.input, borderRadius: R.xl, borderWidth: 1, borderColor: C.border, paddingTop: 6, paddingHorizontal: 6, paddingBottom: 6 },
  input: { color: C.text, fontSize: 16, lineHeight: 22, maxHeight: 160, minHeight: 40, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6 },
  composerBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: R.pill, backgroundColor: C.elevated, maxWidth: "68%" },
  chipTxt: { color: C.textSoft, fontSize: 13, fontWeight: "500", flexShrink: 1 },
  chipAgent: { color: C.muted, fontSize: 13 },
  send: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  stopSquare: { width: 12, height: 12, borderRadius: 2, backgroundColor: "#111" },
  drawer: { position: "absolute", top: 0, bottom: 0, left: 0, borderRightWidth: 1, borderRightColor: C.border },
  toast: { position: "absolute", left: 20, right: 20, backgroundColor: C.elevated, borderRadius: R.md, padding: 12, borderWidth: 1, borderColor: C.borderStrong },
  toastTxt: { color: C.text, fontSize: 14, textAlign: "center" },
});
