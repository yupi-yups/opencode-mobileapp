import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { memo, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { C, mono, R } from "../theme";
import type { Message, Part } from "../types";
import { imagesInMessage } from "../images";
import { requestQuote, useStore } from "../store";
import { ImageAttachments } from "./Images";
import { Markdown } from "./Markdown";
import { Sheet } from "./Sheet";

const TOOL_META: Record<string, { icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  bash: { icon: "terminal-outline", label: "Terminal" },
  shell: { icon: "terminal-outline", label: "Terminal" },
  execute: { icon: "terminal-outline", label: "Ejecutar" },
  subagent: { icon: "git-branch-outline", label: "Subagente" },
  read: { icon: "document-text-outline", label: "Leer" },
  edit: { icon: "create-outline", label: "Editar" },
  write: { icon: "save-outline", label: "Escribir" },
  patch: { icon: "git-compare-outline", label: "Parche" },
  apply_patch: { icon: "git-compare-outline", label: "Parche" },
  grep: { icon: "search-outline", label: "Buscar" },
  glob: { icon: "folder-open-outline", label: "Buscar archivos" },
  list: { icon: "list-outline", label: "Listar" },
  webfetch: { icon: "globe-outline", label: "Web" },
  websearch: { icon: "globe-outline", label: "Búsqueda web" },
  todowrite: { icon: "checkbox-outline", label: "Tareas" },
  todoread: { icon: "checkbox-outline", label: "Tareas" },
  task: { icon: "git-branch-outline", label: "Subagente" },
  question: { icon: "help-circle-outline", label: "Pregunta" },
  skill: { icon: "sparkles-outline", label: "Habilidad" },
};

function shortPath(p: string) {
  const parts = p.split("/").filter(Boolean);
  return parts.length > 2 ? "…/" + parts.slice(-2).join("/") : p;
}

function toolSummary(part: Part) {
  const st = part.state;
  if (st?.title) return st.title;
  const i = (st?.input ?? {}) as Record<string, any>;
  if (typeof i.command === "string") return i.command;
  if (typeof i.filePath === "string") return shortPath(i.filePath);
  if (typeof i.path === "string") return shortPath(i.path);
  if (typeof i.pattern === "string") return i.pattern;
  if (typeof i.url === "string") return i.url;
  if (typeof i.description === "string") return i.description;
  if (typeof i.query === "string") return i.query;
  return "";
}

const ToolRow = memo(function ToolRow({ part }: { part: Part }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const name = part.tool ?? "tool";
  const meta = TOOL_META[name] ?? { icon: "construct-outline" as const, label: name };
  const status = part.state?.status ?? "pending";
  const summary = toolSummary(part);
  const output = part.state?.error ?? part.state?.output ?? "";
  const inp = (part.state?.input ?? {}) as Record<string, any>;
  const inputText =
    typeof inp.command === "string"
      ? "$ " + inp.command
      : Object.keys(inp).length
        ? JSON.stringify(inp, null, 2)
        : "";
  const todos = name === "todowrite" ? ((part.state?.input as any)?.todos as { content: string; status: string }[] | undefined) : undefined;
  return (
    <View style={s.tool}>
      <Pressable style={s.toolHead} onPress={() => setOpen((o) => !o)}>
        <Ionicons name={meta.icon} size={15} color={C.muted} />
        <Text style={s.toolLabel}>{meta.label}</Text>
        <Text style={s.toolSummary} numberOfLines={1}>
          {summary}
        </Text>
        {status === "running" || status === "pending" ? (
          <ActivityIndicator size="small" color={C.muted} />
        ) : status === "error" ? (
          <Ionicons name="close-circle" size={16} color={C.danger} />
        ) : (
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={15} color={C.faint} />
        )}
      </Pressable>
      {todos && todos.length > 0 && (
        <View style={s.todos}>
          {todos.map((t, i) => (
            <View key={i} style={s.todoRow}>
              <Ionicons
                name={t.status === "completed" ? "checkmark-circle" : t.status === "in_progress" ? "ellipse-outline" : "ellipse-outline"}
                size={15}
                color={t.status === "completed" ? C.ok : t.status === "in_progress" ? C.accent : C.faint}
              />
              <Text style={[s.todoTxt, t.status === "completed" && { color: C.muted, textDecorationLine: "line-through" }]}>{t.content}</Text>
            </View>
          ))}
        </View>
      )}
      {open && (
        <View style={s.toolBody}>
          {!!inputText && (
            <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
              <Text style={[s.toolCode, { color: C.muted }]}>{inputText.length > 2000 ? inputText.slice(0, 2000) + " …" : inputText}</Text>
            </ScrollView>
          )}
          {!!output && (
            <ScrollView style={s.outBox} nestedScrollEnabled showsVerticalScrollIndicator>
              <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
                <Text style={[s.toolCode, status === "error" && { color: C.danger }]}>
                  {output.length > 20000 ? output.slice(0, 20000) + "\n…" : output}
                </Text>
              </ScrollView>
            </ScrollView>
          )}
          {!!(output || inputText) && (
            <Pressable style={s.fullBtn} onPress={() => setFull(true)} hitSlop={6}>
              <Ionicons name="expand-outline" size={14} color={C.textSoft} />
              <Text style={s.fullBtnTxt}>Ver completo</Text>
            </Pressable>
          )}
        </View>
      )}
      <ToolViewer
        visible={full}
        onClose={() => setFull(false)}
        title={meta.label}
        input={inputText}
        output={output}
        error={status === "error"}
      />
    </View>
  );
});

// Pantalla completa para ver la salida de una herramienta (terminal, archivos…).
function ToolViewer({
  visible,
  onClose,
  title,
  input,
  output,
  error,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  input: string;
  output: string;
  error: boolean;
}) {
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const all = [input, output].filter(Boolean).join("\n\n");
  const body = (
    <Text style={[s.viewerCode, error && { color: C.danger }]} selectable>
      {input ? <Text style={{ color: C.muted }}>{input + "\n\n"}</Text> : null}
      {output.length > 200000 ? output.slice(0, 200000) + "\n… (salida recortada)" : output}
    </Text>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={title} tall>
      <View style={s.viewerBar}>
        <Pressable style={[s.viewerBtn, wrap && s.viewerBtnOn]} onPress={() => setWrap((w) => !w)}>
          <Ionicons name="return-down-back-outline" size={15} color={wrap ? C.text : C.muted} />
          <Text style={[s.viewerBtnTxt, wrap && { color: C.text }]}>Ajustar líneas</Text>
        </Pressable>
        <Pressable
          style={s.viewerBtn}
          onPress={async () => {
            await Clipboard.setStringAsync(all);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Ionicons name={copied ? "checkmark" : "copy-outline"} size={15} color={C.muted} />
          <Text style={s.viewerBtnTxt}>{copied ? "Copiado" : "Copiar"}</Text>
        </Pressable>
      </View>
      <ScrollView style={s.viewerBox} contentContainerStyle={{ padding: 12 }} nestedScrollEnabled>
        {wrap ? (
          body
        ) : (
          <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
            {body}
          </ScrollView>
        )}
      </ScrollView>
    </Sheet>
  );
}

function Reasoning({ text, live }: { text: string; live: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom: 10 }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={s.reasonHead}>
        <Ionicons name="bulb-outline" size={14} color={C.muted} />
        <Text style={s.reasonLabel}>{live ? "Pensando…" : "Razonamiento"}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={C.faint} />
      </Pressable>
      {open && <Text style={s.reasonText}>{text.trim()}</Text>}
    </View>
  );
}

export const MessageItem = memo(function MessageItem({
  msg,
  live,
  onLongPress,
  highlight,
}: {
  msg: Message;
  live: boolean;
  onLongPress?: (m: Message) => void;
  highlight?: boolean;
}) {
  const baseDir = useStore((st) => st.sessions[msg.info.sessionID]?.directory);
  const images = useMemo(() => imagesInMessage(msg), [msg]);
  if (msg.info.role === "user") {
    const text = msg.parts
      .filter((p) => p.type === "text" && !p.synthetic)
      .map((p) => p.text ?? "")
      .join("\n")
      .trim();
    const files = msg.parts.filter((p) => p.type === "file");
    if (!text && !files.length) return null;
    return (
      <View style={s.userRow}>
        <Pressable
          onLongPress={onLongPress ? () => onLongPress(msg) : undefined}
          delayLongPress={350}
          style={({ pressed }) => [s.userBubble, (pressed || highlight) && { backgroundColor: C.borderStrong }]}
        >
          {files.map((f) => (
            <View key={f.id} style={s.fileChip}>
              <Ionicons name="attach" size={14} color={C.muted} />
              <Text style={s.fileTxt}>{f.filename ?? "archivo"}</Text>
            </View>
          ))}
          {!!text && <Text style={s.userText}>{text}</Text>}
        </Pressable>
        {images.length > 0 && (
          <View style={s.userImages}>
            <ImageAttachments paths={images} keyId={msg.info.id} baseDir={baseDir} />
          </View>
        )}
      </View>
    );
  }

  const loc = msg.parts.find((p) => p.type === "location");
  if (loc) {
    return (
      <View style={s.compactRow}>
        <View style={s.compactLine} />
        <Ionicons name="folder-open-outline" size={13} color={C.faint} />
        <Text style={s.compactTxt} numberOfLines={1}>
          Carpeta: {String(loc.text).split("/").filter(Boolean).pop() ?? loc.text}
        </Text>
        <View style={s.compactLine} />
      </View>
    );
  }
  if (msg.parts.some((p) => p.type === "compaction")) {
    const running = msg.parts.some((p) => p.type === "compaction" && p.text === "running");
    return (
      <View style={s.compactRow}>
        <View style={s.compactLine} />
        <Ionicons name="contract-outline" size={13} color={C.faint} />
        <Text style={s.compactTxt}>{running ? "Compactando conversación…" : "Conversación compactada"}</Text>
        <View style={s.compactLine} />
      </View>
    );
  }
  // En v1, el resumen generado al compactar es un mensaje "summary": no se muestra.
  if (msg.info.summary) return null;

  const visible = msg.parts.filter((p) => ["text", "reasoning", "tool", "patch"].includes(p.type) && !(p.type === "text" && p.synthetic));
  const err = msg.info.error;
  const fullText = visible
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "")
    .join("\n\n")
    .trim();
  return (
    <View style={[s.assistant, highlight && { backgroundColor: C.surface, borderRadius: R.md }]}>
      {visible.map((p) => {
        // Solo el texto responde a "mantener presionado"; así las cajas de terminal se pueden deslizar.
        if (p.type === "text")
          return p.text?.trim() ? (
            <Markdown key={p.id} text={p.text} />
          ) : null;
        if (p.type === "reasoning") return p.text?.trim() ? <Reasoning key={p.id} text={p.text} live={live && !msg.info.time.completed} /> : null;
        if (p.type === "tool") return <ToolRow key={p.id} part={p} />;
        if (p.type === "patch" && p.files?.length)
          return (
            <View key={p.id} style={s.patch}>
              <Ionicons name="git-compare-outline" size={14} color={C.accent} />
              <Text style={s.patchTxt}>
                {p.files.length === 1 ? "1 archivo modificado: " : `${p.files.length} archivos modificados: `}
                {p.files.map(shortPath).join(", ")}
              </Text>
            </View>
          );
        return null;
      })}
      {err && err.name !== "MessageAbortedError" && (
        <View style={s.errorBox}>
          <Ionicons name="alert-circle" size={16} color={C.danger} />
          <Text style={s.errorTxt}>{err.data?.message ?? err.name}</Text>
        </View>
      )}
      {err?.name === "MessageAbortedError" && <Text style={s.aborted}>Detenido</Text>}
      {images.length > 0 && <ImageAttachments paths={images} keyId={msg.info.id} baseDir={baseDir} />}
      {!!fullText && !!msg.info.time.completed && (
        <View style={s.footer}>
          <CopyButton text={fullText} />
          <Pressable hitSlop={10} style={s.copyRow} onPress={() => requestQuote(fullText)}>
            <Ionicons name="chatbox-ellipses-outline" size={15} color={C.faint} />
          </Pressable>
        </View>
      )}
    </View>
  );
});

// Botón pequeño bajo cada respuesta, como en las apps de IA.
function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <Pressable
      hitSlop={10}
      style={s.copyRow}
      onPress={async () => {
        await Clipboard.setStringAsync(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      <Ionicons name={done ? "checkmark" : "copy-outline"} size={15} color={C.faint} />
      {done && <Text style={s.copyTxt}>Copiado</Text>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  userRow: { alignItems: "flex-end", marginBottom: 18, marginTop: 4 },
  userBubble: {
    maxWidth: "85%",
    backgroundColor: C.userBubble,
    borderRadius: R.lg,
    borderBottomRightRadius: 6,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  userText: { color: C.text, fontSize: 16, lineHeight: 23 },
  fileChip: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 6 },
  fileTxt: { color: C.muted, fontSize: 13 },
  assistant: { marginBottom: 18 },
  tool: { borderWidth: 1, borderColor: C.border, borderRadius: R.md, marginBottom: 8, backgroundColor: C.surface },
  toolHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, paddingVertical: 9 },
  toolLabel: { color: C.textSoft, fontSize: 13, fontWeight: "600" },
  toolSummary: { color: C.muted, fontSize: 13, flex: 1, fontFamily: mono },
  toolBody: { borderTopWidth: 1, borderTopColor: C.border, padding: 10 },
  outBox: { maxHeight: 260, marginTop: 8, backgroundColor: C.codeBg, borderRadius: R.sm, padding: 8 },
  fullBtn: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-end", marginTop: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.pill, backgroundColor: C.elevated },
  fullBtnTxt: { color: C.textSoft, fontSize: 12, fontWeight: "600" },
  viewerBar: { flexDirection: "row", gap: 8, marginBottom: 10 },
  viewerBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: R.pill, borderWidth: 1, borderColor: C.border },
  viewerBtnOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  viewerBtnTxt: { color: C.muted, fontSize: 13, fontWeight: "500" },
  viewerBox: { flex: 1, backgroundColor: C.codeBg, borderRadius: R.md, borderWidth: 1, borderColor: C.border },
  viewerCode: { fontFamily: mono, fontSize: 12, lineHeight: 18, color: C.textSoft },
  toolCode: { fontFamily: mono, fontSize: 12, lineHeight: 18, color: C.textSoft },
  todos: { paddingHorizontal: 12, paddingBottom: 10, gap: 6 },
  todoRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  todoTxt: { color: C.textSoft, fontSize: 14, flex: 1, lineHeight: 19 },
  reasonHead: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  reasonLabel: { color: C.muted, fontSize: 14 },
  reasonText: { color: C.muted, fontSize: 14, lineHeight: 21, marginTop: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: C.border },
  patch: { flexDirection: "row", gap: 8, alignItems: "flex-start", backgroundColor: C.accentSoft, borderRadius: R.md, padding: 10, marginBottom: 8 },
  patchTxt: { color: C.textSoft, fontSize: 13, flex: 1, lineHeight: 19 },
  errorBox: { flexDirection: "row", gap: 8, backgroundColor: C.dangerSoft, borderRadius: R.md, padding: 10, alignItems: "flex-start" },
  errorTxt: { color: C.danger, fontSize: 14, flex: 1, lineHeight: 20 },
  aborted: { color: C.faint, fontSize: 13, fontStyle: "italic" },
  userImages: { width: "85%", marginTop: 8 },
  footer: { flexDirection: "row", gap: 16, alignItems: "center" },
  copyRow: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingVertical: 4, marginTop: -2 },
  copyTxt: { color: C.faint, fontSize: 12 },
  compactRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 14 },
  compactLine: { flex: 1, height: 1, backgroundColor: C.border },
  compactTxt: { color: C.faint, fontSize: 12 },
});
