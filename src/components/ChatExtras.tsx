import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Dimensions, Easing, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { changeDirectory, forkFrom, messageText, revertTo, showToast, undoRevert, useStore } from "../store";
import { C, R } from "../theme";
import type { Message } from "../types";
import { FolderBrowser } from "./ProjectSheet";
import { Sheet } from "./Sheet";

// ---------- Menú al mantener presionado un mensaje tuyo ----------

// Convierte un texto en cita de Markdown ("> …") para pegarla en tu próximo mensaje.
export function quote(text: string) {
  return (
    text
      .trim()
      .split("\n")
      .map((l) => (l.trim() ? "> " + l : ">"))
      .join("\n") + "\n\n"
  );
}

// Quita las marcas de Markdown para mostrar el texto limpio al seleccionar.
export function plainText(md: string) {
  return md
    .replace(/^[ \t]*(```|~~~).*$/gm, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "• ")
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "$1$2")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Action = { key: string; icon: keyof typeof Ionicons.glyphMap; label: string; danger?: boolean; run: () => void };

function ActionRow({ actions }: { actions: Action[] }) {
  return (
    <View style={s.tiles}>
      {actions.map((a) => (
        <Pressable key={a.key} onPress={a.run} style={({ pressed }) => [s.tile, pressed && { backgroundColor: C.borderStrong }]}>
          <Ionicons name={a.icon} size={22} color={a.danger ? C.danger : C.text} />
          <Text style={[s.tileTxt, a.danger && { color: C.danger }]}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function MessageActions({
  msg,
  onClose,
  setComposer,
  appendComposer,
}: {
  msg: Message | null;
  onClose: () => void;
  setComposer: (t: string) => void;
  appendComposer: (t: string) => void;
}) {
  const text = messageText(msg ?? undefined);
  const [selecting, setSelecting] = useState<string | null>(null);
  const isAssistant = msg?.info.role === "assistant";

  useEffect(() => {
    if (msg) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, [msg]);

  const copy = async (t: string) => {
    await Clipboard.setStringAsync(t);
    showToast("Copiado");
  };

  const actions: Action[] = isAssistant
    ? [
        { key: "copy", icon: "copy-outline", label: "Copiar", run: () => (onClose(), copy(text)) },
        { key: "quote", icon: "chatbox-ellipses-outline", label: "Citar", run: () => (onClose(), appendComposer(quote(plainText(text)))) },
        { key: "select", icon: "text-outline", label: "Seleccionar", run: () => setSelecting(plainText(text)) },
      ]
    : [
        { key: "copy", icon: "copy-outline", label: "Copiar", run: () => (onClose(), copy(text)) },
        {
          key: "fork",
          icon: "git-branch-outline",
          label: "Fork",
          run: async () => {
            const m = msg;
            onClose();
            if (m && (await forkFrom(m.info.id))) setComposer(text);
          },
        },
        {
          key: "revert",
          icon: "arrow-undo-outline",
          label: "Revertir",
          danger: true,
          run: async () => {
            const m = msg;
            onClose();
            if (m && (await revertTo(m.info.id))) setComposer(text);
          },
        },
      ];

  return (
    <>
      <Sheet visible={!!msg && selecting === null} onClose={onClose}>
        <Text style={s.preview} numberOfLines={4}>
          {isAssistant ? plainText(text) : text}
        </Text>
        <ActionRow actions={actions} />
        {!isAssistant && (
          <Text style={s.hint}>Revertir deshace este mensaje, lo que vino después y sus cambios en archivos. Fork abre una conversación nueva desde aquí.</Text>
        )}
      </Sheet>
      <SelectTextSheet
        text={selecting}
        onClose={() => {
          setSelecting(null);
          onClose();
        }}
        onCopy={copy}
        onQuote={(t) => appendComposer(quote(t))}
      />
    </>
  );
}

// ---------- Seleccionar una parte del texto ----------

function SelectTextSheet({
  text,
  onClose,
  onCopy,
  onQuote,
}: {
  text: string | null;
  onClose: () => void;
  onCopy: (t: string) => void;
  onQuote: (t: string) => void;
}) {
  const [sel, setSel] = useState({ start: 0, end: 0 });
  useEffect(() => {
    if (text !== null) setSel({ start: 0, end: 0 });
  }, [text]);
  const chosen = text ? text.slice(Math.min(sel.start, sel.end), Math.max(sel.start, sel.end)) : "";
  const has = chosen.trim().length > 0;
  return (
    <Sheet visible={text !== null} onClose={onClose} title="Seleccionar texto" tall>
      <Text style={s.selHelp}>Mantén presionado y arrastra para marcar la parte que quieres.</Text>
      <View style={s.selBox}>
        <TextInput
          testID="select-text"
          value={text ?? ""}
          onChangeText={() => {}}
          multiline
          showSoftInputOnFocus={false}
          contextMenuHidden={false}
          caretHidden
          scrollEnabled
          onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
          style={s.selInput}
          textAlignVertical="top"
        />
      </View>
      <Text style={s.selCount}>{has ? `${chosen.trim().length} caracteres seleccionados` : "Nada seleccionado: se usará todo el texto"}</Text>
      <View style={s.selActions}>
        <Pressable
          style={[s.selBtn, { backgroundColor: C.text }]}
          onPress={() => {
            onQuote(has ? chosen : text ?? "");
            onClose();
          }}
        >
          <Ionicons name="chatbox-ellipses-outline" size={17} color="#111" />
          <Text style={[s.selBtnTxt, { color: "#111" }]}>{has ? "Citar selección" : "Citar todo"}</Text>
        </Pressable>
        <Pressable
          style={s.selBtn}
          onPress={() => {
            onCopy(has ? chosen : text ?? "");
            onClose();
          }}
        >
          <Ionicons name="copy-outline" size={17} color={C.text} />
          <Text style={s.selBtnTxt}>{has ? "Copiar selección" : "Copiar todo"}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

// ---------- Aviso mientras hay mensajes revertidos ----------

export function RevertBanner({ hidden }: { hidden: number }) {
  return (
    <View style={s.banner}>
      <Ionicons name="arrow-undo-outline" size={16} color={C.accent} />
      <Text style={s.bannerTxt}>
        {hidden === 1 ? "1 mensaje deshecho." : `${hidden} mensajes deshechos.`} Edita y envía para seguir desde aquí.
      </Text>
      <Pressable onPress={undoRevert} hitSlop={8} style={s.bannerBtn}>
        <Text style={s.bannerBtnTxt}>Restaurar</Text>
      </Pressable>
    </View>
  );
}

// ---------- /cd: cambiar carpeta sin cambiar de conversación ----------

export function CdSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const directory = useStore((s) => s.directory);
  const home = useStore((s) => s.home);
  const hasSession = useStore((s) => !!s.sessionId);
  return (
    <Sheet visible={visible} onClose={onClose} title="Cambiar carpeta de trabajo" tall>
      <Text style={s.cdHelp}>
        {hasSession ? "La conversación sigue igual; opencode trabajará en la carpeta que elijas." : "La próxima conversación empezará en la carpeta que elijas."}
      </Text>
      {visible && (
        <FolderBrowser
          start={directory ?? home ?? "/"}
          pickLabel="Usar esta carpeta"
          onPick={(d) => {
            onClose();
            if (d !== directory) changeDirectory(d);
          }}
        />
      )}
    </Sheet>
  );
}

// ---------- Panel derecho: tus últimos mensajes ----------

const PANEL_W = Math.min(Dimensions.get("window").width * 0.84, 360);

function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(t).toLocaleDateString();
}

export function HistoryPanel({
  open,
  onClose,
  messages,
  onJump,
  onLongPress,
}: {
  open: boolean;
  onClose: () => void;
  messages: Message[];
  onJump: (m: Message) => void;
  onLongPress: (m: Message) => void;
}) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!open) setAll(false);
    Animated.timing(anim, { toValue: open ? 1 : 0, duration: 230, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, anim]);

  const mine = useMemo(() => messages.filter((m) => m.info.role === "user" && messageText(m)).reverse(), [messages]);
  const shown = all ? mine : mine.slice(0, 5);

  // Deslizar hacia la derecha para cerrar.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dx > 12 && Math.abs(g.dy) < Math.abs(g.dx),
        onPanResponderRelease: (_e, g) => {
          if (g.dx > 50) onClose();
        },
      }),
    [onClose],
  );

  return (
    <>
      <Animated.View pointerEvents={open ? "auto" : "none"} style={[StyleSheet.absoluteFill, { backgroundColor: C.overlay, opacity: anim }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        style={[
          s.panel,
          { width: PANEL_W, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 10 },
          { transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [PANEL_W, 0] }) }] },
        ]}
      >
        <View style={s.panelHead}>
          <Text style={s.panelTitle}>Tus mensajes</Text>
          <Text style={s.panelCount}>{mine.length}</Text>
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
          {shown.map((m) => (
            <Pressable
              key={m.info.id}
              onPress={() => onJump(m)}
              onLongPress={() => onLongPress(m)}
              style={({ pressed }) => [s.hItem, pressed && { backgroundColor: C.elevated }]}
            >
              <Text style={s.hText} numberOfLines={all ? 2 : 3}>
                {messageText(m)}
              </Text>
              <Text style={s.hTime}>{ago(m.info.time.created)}</Text>
            </Pressable>
          ))}
          {!mine.length && <Text style={s.empty}>Todavía no enviaste mensajes en esta conversación.</Text>}
          {!all && mine.length > 5 && (
            <Pressable testID="btn-history-all" onPress={() => setAll(true)} style={s.more} hitSlop={8}>
              <Ionicons name="ellipsis-horizontal" size={22} color={C.muted} />
              <Text style={s.moreTxt}>Ver los {mine.length}</Text>
            </Pressable>
          )}
        </ScrollView>
      </Animated.View>
    </>
  );
}

// Franja invisible en el borde derecho: deslizar hacia la izquierda abre el panel.
export function RightEdgeSwipe({ onOpen, top, bottom }: { onOpen: () => void; top: number; bottom: number }) {
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) => g.dx < -8 && Math.abs(g.dy) < Math.abs(g.dx),
        onPanResponderRelease: (_e, g) => {
          if (g.dx < -40 || g.vx < -0.5) onOpen();
        },
      }),
    [onOpen],
  );
  return <View {...pan.panHandlers} style={[s.edge, { top, bottom }]} />;
}

const s = StyleSheet.create({
  tiles: { flexDirection: "row", gap: 8, marginBottom: 6 },
  tile: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 14, borderRadius: R.lg, backgroundColor: C.elevated },
  tileTxt: { color: C.text, fontSize: 13, fontWeight: "600" },
  hint: { color: C.faint, fontSize: 12, lineHeight: 17, marginTop: 8, paddingHorizontal: 4 },
  preview: { color: C.muted, fontSize: 14, lineHeight: 20, backgroundColor: C.elevated, borderRadius: R.md, padding: 12, marginBottom: 10 },
  action: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: R.md },
  actionIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.elevated, alignItems: "center", justifyContent: "center" },
  actionTitle: { color: C.text, fontSize: 16, fontWeight: "600" },
  actionDesc: { color: C.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.accentSoft, borderRadius: R.md, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 8 },
  bannerTxt: { color: C.textSoft, fontSize: 13, flex: 1, lineHeight: 18 },
  bannerBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: R.pill, backgroundColor: C.elevated },
  bannerBtnTxt: { color: C.text, fontSize: 13, fontWeight: "600" },
  selHelp: { color: C.muted, fontSize: 13, marginBottom: 8, paddingHorizontal: 4 },
  selBox: { flex: 1, backgroundColor: C.elevated, borderRadius: R.md, borderWidth: 1, borderColor: C.border },
  selInput: { flex: 1, color: C.text, fontSize: 15, lineHeight: 22, padding: 12 },
  selCount: { color: C.faint, fontSize: 12, marginVertical: 8, paddingHorizontal: 4 },
  selActions: { flexDirection: "row", gap: 8 },
  selBtn: { flex: 1, height: 46, borderRadius: R.pill, borderWidth: 1, borderColor: C.border, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  selBtnTxt: { color: C.text, fontSize: 14, fontWeight: "600" },
  cdHelp: { color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 10, paddingHorizontal: 4 },
  panel: { position: "absolute", top: 0, bottom: 0, right: 0, backgroundColor: C.surface, borderLeftWidth: 1, borderLeftColor: C.border, paddingHorizontal: 12 },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, marginBottom: 10 },
  panelTitle: { color: C.text, fontSize: 18, fontWeight: "700" },
  panelCount: { color: C.faint, fontSize: 13 },
  hItem: { paddingHorizontal: 10, paddingVertical: 11, borderRadius: R.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  hText: { color: C.textSoft, fontSize: 15, lineHeight: 21 },
  hTime: { color: C.faint, fontSize: 11, marginTop: 4 },
  empty: { color: C.faint, fontSize: 14, textAlign: "center", marginTop: 30, paddingHorizontal: 16, lineHeight: 20 },
  more: { alignItems: "center", paddingVertical: 14, gap: 2 },
  moreTxt: { color: C.faint, fontSize: 12 },
  edge: { position: "absolute", right: 0, width: 26 },
});
