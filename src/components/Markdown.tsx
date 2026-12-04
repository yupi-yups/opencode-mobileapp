import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import React, { memo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { attachQuote } from "../../modules/selectable-text";
import { C, mono, R } from "../theme";

// Renderizador de Markdown liviano: títulos, listas, citas, bloques de código,
// negrita, cursiva, código en línea y enlaces. Tolera texto a medio llegar
// (streaming), por ejemplo un bloque de código que aún no se cierra.

type Block =
  | { k: "p"; text: string }
  | { k: "h"; level: number; text: string }
  | { k: "code"; lang: string; text: string }
  | { k: "ul" | "ol"; items: { text: string; n?: string }[] }
  | { k: "quote"; text: string }
  | { k: "hr" };

function parse(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ k: "p", text: para.join("\n") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)/);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1]))
        code.push(lines[i++]);
      out.push({ k: "code", lang: fence[2] || "", text: code.join("\n") });
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      out.push({ k: "h", level: h[1].length, text: h[2] });
      continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      flush();
      out.push({ k: "hr" });
      continue;
    }
    const ul = line.match(/^(\s*)[-*+]\s+(.*)$/);
    const ol = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
    if (ul || ol) {
      flush();
      const kind = ul ? "ul" : "ol";
      const items: { text: string; n?: string }[] = [];
      while (i < lines.length) {
        const a = lines[i].match(/^\s*[-*+]\s+(.*)$/);
        const b = lines[i].match(/^\s*(\d+)[.)]\s+(.*)$/);
        if (kind === "ul" && a) items.push({ text: a[1] });
        else if (kind === "ol" && b) items.push({ text: b[2], n: b[1] });
        else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length)
          items[items.length - 1].text += "\n" + lines[i].trim();
        else break;
        i++;
      }
      i--;
      out.push({ k: kind, items });
      continue;
    }
    if (/^\s*>/.test(line)) {
      flush();
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]))
        q.push(lines[i++].replace(/^\s*>\s?/, ""));
      i--;
      out.push({ k: "quote", text: q.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

function Inline({ text, style }: { text: string; style?: any }) {
  const nodes: React.ReactNode[] = [];
  const re =
    /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const t = m[0];
    if (m[1])
      nodes.push(
        <Text key={k++} style={s.inlineCode}>
          {t.slice(1, -1)}
        </Text>,
      );
    else if (m[2])
      nodes.push(
        <Text key={k++} style={s.bold}>
          <Inline text={t.slice(2, -2)} />
        </Text>,
      );
    else if (m[3])
      nodes.push(
        <Text key={k++} style={s.italic}>
          {t.slice(1, -1)}
        </Text>,
      );
    else if (m[4]) {
      const lm = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!;
      nodes.push(
        <Text
          key={k++}
          style={s.link}
          onPress={() => Linking.openURL(lm[2]).catch(() => {})}
        >
          {lm[1]}
        </Text>,
      );
    }
    last = m.index + t.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <Text style={style}>{nodes}</Text>;
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={s.codeWrap}>
      <View style={s.codeHead}>
        <Text style={s.codeLang}>{lang || "código"}</Text>
        <Pressable
          hitSlop={10}
          onPress={async () => {
            await Clipboard.setStringAsync(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          style={s.copyBtn}
        >
          <Ionicons
            name={copied ? "checkmark" : "copy-outline"}
            size={14}
            color={C.muted}
          />
          <Text style={s.copyTxt}>{copied ? "Copiado" : "Copiar"}</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ padding: 12 }}
      >
        <Text style={s.code} selectable>
          {text}
        </Text>
      </ScrollView>
    </View>
  );
}

// Contenido en línea (negrita, cursiva, código, enlaces) sin envolver en su propio <Text>.
function inline(text: string, key: string): React.ReactNode {
  return <Inline key={key} text={text} />;
}

function blockNodes(b: Block, key: string): React.ReactNode {
  switch (b.k) {
    case "p":
      return inline(b.text, key);
    case "h":
      return (
        <Text key={key} style={[s.h, b.level <= 1 ? s.h1 : b.level === 2 ? s.h2 : s.h3]}>
          <Inline text={b.text} />
        </Text>
      );
    case "quote":
      return (
        <Text key={key} style={s.quoteTxt}>
          {"▎ "}
          <Inline text={b.text.replace(/\n/g, "\n▎ ")} />
        </Text>
      );
    case "hr":
      return (
        <Text key={key} style={s.hrTxt}>
          {"────────────"}
        </Text>
      );
    case "ul":
    case "ol":
      return (
        <Text key={key}>
          {b.items.map((it, j) => (
            <Text key={j}>
              {j > 0 ? "\n" : ""}
              <Text style={s.bullet}>{b.k === "ol" ? `${it.n ?? j + 1}.  ` : "•  "}</Text>
              <Inline text={it.text} />
            </Text>
          ))}
        </Text>
      );
    default:
      return null;
  }
}

// Todo el texto entre bloques de código va en un solo <Text> seleccionable, para poder
// marcar varios párrafos seguidos. En Android, el menú de selección incluye "Citar".
function SelectableRun({ blocks, id }: { blocks: Block[]; id: string }) {
  const ref = useRef<any>(null);
  const attached = useRef(false);
  return (
    <Text
      ref={ref}
      selectable
      selectionColor="rgba(232,130,90,0.35)"
      style={s.p}
      onLayout={() => {
        if (!attached.current) {
          attached.current = true;
          attachQuote(ref.current);
        }
      }}
    >
      {blocks.map((b, i) => (
        <Text key={i}>
          {i > 0 ? "\n\n" : ""}
          {blockNodes(b, id + ":" + i)}
        </Text>
      ))}
    </Text>
  );
}

export const Markdown = memo(function Markdown({ text }: { text: string; onLongPress?: () => void }) {
  const blocks = parse(text);
  const out: React.ReactNode[] = [];
  let run: Block[] = [];
  const flush = (k: number) => {
    if (run.length) out.push(<SelectableRun key={"r" + k} id={"r" + k} blocks={run} />);
    run = [];
  };
  blocks.forEach((b, i) => {
    if (b.k === "code") {
      flush(i);
      out.push(<CodeBlock key={"c" + i} lang={b.lang} text={b.text} />);
    } else run.push(b);
  });
  flush(blocks.length);
  return <View>{out}</View>;
});

const s = StyleSheet.create({
  p: { color: C.text, fontSize: 16, lineHeight: 24, marginBottom: 10 },
  h: { fontWeight: "700", color: C.text },
  h1: { fontSize: 22, lineHeight: 30 },
  h2: { fontSize: 19, lineHeight: 27 },
  h3: { fontSize: 17, lineHeight: 25 },
  bold: { fontWeight: "700", color: C.text },
  italic: { fontStyle: "italic" },
  link: { color: C.accent, textDecorationLine: "underline" },
  inlineCode: {
    fontFamily: mono,
    fontSize: 14,
    backgroundColor: C.elevated,
    color: "#F0B79A",
  },
  codeWrap: {
    backgroundColor: C.codeBg,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 12,
    overflow: "hidden",
  },
  codeHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: C.surface,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  codeLang: { color: C.muted, fontSize: 12, fontFamily: mono },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  copyTxt: { color: C.muted, fontSize: 12 },
  code: { fontFamily: mono, fontSize: 13, lineHeight: 20, color: C.textSoft },
  li: { flexDirection: "row", gap: 8, paddingLeft: 4 },
  bullet: { color: C.muted },
  quoteTxt: { color: C.textSoft },
  hrTxt: { color: C.border },
});
