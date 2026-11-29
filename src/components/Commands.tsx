import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { APP_COMMANDS, type CommandHandlers, runAppAction } from "../slash";
import { compactSession, contextUsage, useStore } from "../store";
import { C, R } from "../theme";
import { Sheet } from "./Sheet";
import { Button } from "./ui";

// Lista que aparece sobre la caja de texto al escribir "/".
export { handleSlash } from "../slash";

export function SlashMenu({ text, onPick, handlers }: { text: string; onPick: (fill: string | null) => void; handlers: CommandHandlers }) {
  const serverCommands = useStore((s) => s.commands);
  const query = text.startsWith("/") && !/\s/.test(text) ? text.slice(1).toLowerCase() : null;
  const items = useMemo(() => {
    if (query === null) return [];
    const app = APP_COMMANDS.filter((c) => c.name.startsWith(query) || c.aliases.some((a) => a.startsWith(query)));
    const srv = serverCommands
      .filter((c) => !APP_COMMANDS.some((a) => a.name === c.name))
      .map((c) => {
        // Busca al inicio del nombre, de cada parte (checkmk:analyze_host → "analyze", "host") o en la descripción.
        const n = c.name.toLowerCase();
        const score = !query || n.startsWith(query) ? 0 : n.split(/[:_\-]/).some((w) => w.startsWith(query)) ? 1 : n.includes(query) ? 2 : (c.description ?? "").toLowerCase().includes(query) ? 3 : -1;
        return { ...c, icon: "terminal-outline" as const, score };
      })
      .filter((c) => c.score >= 0)
      .sort((x, y) => x.score - y.score);
    return [...app, ...srv];
  }, [query, serverCommands]);
  if (!items.length) return null;
  return (
    <View style={s.menu}>
      <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 260 }}>
        {items.map((c) => (
          <Pressable
            key={(c.builtin ? "app:" : "srv:") + c.name}
            style={({ pressed }) => [s.item, pressed && { backgroundColor: C.elevated }]}
            onPress={() => {
              if ("action" in c) {
                onPick(null);
                runAppAction((c as any).action, handlers);
              } else onPick(`/${c.name} `); // los de opencode pueden llevar texto extra
            }}
          >
            <Ionicons name={c.icon} size={17} color={c.builtin ? C.accent : C.muted} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>/{c.name}</Text>
              {!!c.description && (
                <Text style={s.desc} numberOfLines={1}>
                  {c.description}
                </Text>
              )}
            </View>
            {!c.builtin && <Text style={s.badge}>opencode</Text>}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const fmt = (n: number) => (n >= 1000000 ? (n / 1000000).toFixed(1) + " M" : n >= 1000 ? Math.round(n / 1000) + " mil" : String(n));

const pctText = (pct: number, used: number) => (pct === 0 && used > 0 ? "<1%" : `${pct}%`);

// Indicador pequeño del uso de contexto, junto al botón de enviar.
export function ContextBadge({ onPress }: { onPress: () => void }) {
  const u = useStore(contextUsage);
  if (!u) return null;
  const pct = u.pct;
  const color = pct === undefined ? C.muted : pct >= 85 ? C.danger : pct >= 60 ? "#E8B65A" : C.muted;
  return (
    <Pressable testID="btn-context" onPress={onPress} hitSlop={8} style={s.badgeBtn}>
      <View style={[s.ring, { borderColor: color }]}>
        <View style={[s.ringFill, { height: `${pct ?? 0}%`, backgroundColor: color }]} />
      </View>
      <Text style={[s.badgeTxt, { color }]}>{pct !== undefined ? pctText(pct, u.used) : fmt(u.used)}</Text>
    </Pressable>
  );
}

export function ContextSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const u = useStore(contextUsage);
  const busy = useStore((s) => (s.sessionId ? s.status[s.sessionId] === "busy" : false));
  const pct = u?.pct ?? 0;
  return (
    <Sheet visible={visible} onClose={onClose} title="Contexto de la conversación">
      {u ? (
        <>
          <View style={s.barBg}>
            <View style={[s.barFill, { width: `${pct}%`, backgroundColor: pct >= 85 ? C.danger : pct >= 60 ? "#E8B65A" : C.accent }]} />
          </View>
          <Text style={s.big}>{u.pct !== undefined ? `${pctText(u.pct, u.used)} usado` : `${fmt(u.used)} tokens`}</Text>
          <Text style={s.small}>
            {fmt(u.used)} tokens{u.limit ? ` de ${fmt(u.limit)} disponibles en este modelo` : ""}
          </Text>
          <Text style={s.help}>
            Cuando se llena, el modelo empieza a olvidar o falla. Compactar resume la conversación y libera espacio sin perder lo importante.
          </Text>
        </>
      ) : (
        <Text style={s.help}>Todavía no hay datos de contexto. Aparecen después de la primera respuesta.</Text>
      )}
      <Button
        title={busy ? "opencode está trabajando…" : "Compactar conversación"}
        icon="contract-outline"
        disabled={busy || !u}
        onPress={() => {
          onClose();
          compactSession();
        }}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  menu: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, borderRadius: R.lg, marginBottom: 8, overflow: "hidden" },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
  name: { color: C.text, fontSize: 15, fontWeight: "600" },
  desc: { color: C.muted, fontSize: 12, marginTop: 1 },
  badge: { color: C.faint, fontSize: 11, borderWidth: 1, borderColor: C.border, borderRadius: R.pill, paddingHorizontal: 7, paddingVertical: 2 },
  badgeBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 6 },
  ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, overflow: "hidden", justifyContent: "flex-end" },
  ringFill: { width: "100%", opacity: 0.6 },
  badgeTxt: { fontSize: 12, fontWeight: "600" },
  barBg: { height: 10, borderRadius: 5, backgroundColor: C.elevated, overflow: "hidden", marginBottom: 14 },
  barFill: { height: "100%", borderRadius: 5 },
  big: { color: C.text, fontSize: 22, fontWeight: "700" },
  small: { color: C.muted, fontSize: 14, marginTop: 4 },
  help: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 12, marginBottom: 16 },
});
