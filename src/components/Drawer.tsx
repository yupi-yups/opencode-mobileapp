import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Alert, Pressable, SectionList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { deleteSession, newChat, refreshSessions, renameSession, selectSession, useStore } from "../store";
import { C, R } from "../theme";
import type { Session } from "../types";
import { baseName, displayTitle } from "./ProjectSheet";
import { Sheet } from "./Sheet";
import { Button, Field } from "./ui";

function groupByDate(list: Session[]) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86400000;
  const groups: Record<string, Session[]> = { Hoy: [], Ayer: [], "Últimos 7 días": [], "Últimos 30 días": [], Anteriores: [] };
  for (const s of list) {
    const t = s.time.updated;
    if (t >= startToday) groups.Hoy.push(s);
    else if (t >= startToday - day) groups.Ayer.push(s);
    else if (t >= startToday - 7 * day) groups["Últimos 7 días"].push(s);
    else if (t >= startToday - 30 * day) groups["Últimos 30 días"].push(s);
    else groups.Anteriores.push(s);
  }
  return Object.entries(groups)
    .filter(([, d]) => d.length)
    .map(([title, data]) => ({ title, data }));
}

export function DrawerContent({ onClose, onOpenProjects, onOpenSettings }: { onClose: () => void; onOpenProjects: () => void; onOpenSettings: () => void }) {
  const insets = useSafeAreaInsets();
  const directory = useStore((s) => s.directory);
  const sessionsMap = useStore((s) => s.sessions);
  const current = useStore((s) => s.sessionId);
  const status = useStore((s) => s.status);
  const conn = useStore((s) => s.conn);
  const online = useStore((s) => s.online);
  const [renaming, setRenaming] = useState<Session | null>(null);
  const [title, setTitle] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const sections = useMemo(() => {
    const list = Object.values(sessionsMap)
      .filter((s) => s.directory === directory)
      .sort((a, b) => b.time.updated - a.time.updated);
    return groupByDate(list);
  }, [sessionsMap, directory]);

  const options = (s: Session) =>
    Alert.alert(displayTitle(s.title), undefined, [
      {
        text: "Renombrar",
        onPress: () => {
          setTitle(s.title);
          setRenaming(s);
        },
      },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: () =>
          Alert.alert("Eliminar conversación", "Se borrará también del computador. No se puede deshacer.", [
            { text: "Cancelar", style: "cancel" },
            { text: "Eliminar", style: "destructive", onPress: () => deleteSession(s.id) },
          ]),
      },
      { text: "Cancelar", style: "cancel" },
    ]);

  return (
    <View style={[s.wrap, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 8 }]}>
      <Pressable testID="drawer-project" style={s.project} onPress={onOpenProjects}>
        <View style={s.projectIcon}>
          <Ionicons name="folder" size={16} color={C.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.projectLabel}>Proyecto</Text>
          <Text style={s.projectName} numberOfLines={1}>
            {directory ? baseName(directory) : "Elegir proyecto"}
          </Text>
        </View>
        <Ionicons name="chevron-expand" size={18} color={C.muted} />
      </Pressable>

      <Pressable
        style={({ pressed }) => [s.newChat, pressed && { backgroundColor: C.elevated }]}
        onPress={() => {
          newChat();
          onClose();
        }}
      >
        <Ionicons name="create-outline" size={20} color={C.text} />
        <Text style={s.newChatTxt}>Nueva conversación</Text>
      </Pressable>

      <SectionList
        sections={sections}
        keyExtractor={(i) => i.id}
        style={{ flex: 1 }}
        stickySectionHeadersEnabled={false}
        refreshing={refreshing}
        onRefresh={async () => {
          setRefreshing(true);
          await refreshSessions();
          setRefreshing(false);
        }}
        renderSectionHeader={({ section }) => <Text style={s.section}>{section.title}</Text>}
        renderItem={({ item }) => {
          const on = item.id === current;
          const busy = status[item.id] === "busy" || status[item.id] === "retry";
          return (
            <Pressable
              onPress={() => {
                selectSession(item.id);
                onClose();
              }}
              onLongPress={() => options(item)}
              style={({ pressed }) => [s.item, (on || pressed) && { backgroundColor: C.elevated }]}
            >
              <Text style={[s.itemTxt, on && { color: C.text }]} numberOfLines={1}>
                {displayTitle(item.title)}
              </Text>
              {busy && <View style={s.busyDot} />}
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={s.empty}>Todavía no hay conversaciones en este proyecto.</Text>}
      />

      <Pressable style={s.footer} onPress={onOpenSettings}>
        <View style={[s.dot, { backgroundColor: online ? C.ok : C.faint }]} />
        <View style={{ flex: 1 }}>
          <Text style={s.footName} numberOfLines={1}>
            {conn?.name || "Mi computador"}
          </Text>
          <Text style={s.footSub}>{online ? "Conectado" : "Reconectando…"}</Text>
        </View>
        <Ionicons name="settings-outline" size={20} color={C.muted} />
      </Pressable>

      <Sheet visible={!!renaming} onClose={() => setRenaming(null)} title="Renombrar conversación">
        <Field value={title} onChangeText={setTitle} autoFocus autoCapitalize="sentences" />
        <Button
          title="Guardar"
          onPress={() => {
            if (renaming && title.trim()) renameSession(renaming.id, title.trim());
            setRenaming(null);
          }}
        />
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.surface, paddingHorizontal: 10 },
  project: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: R.md, backgroundColor: C.elevated, marginBottom: 8 },
  projectIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.accentSoft, alignItems: "center", justifyContent: "center" },
  projectLabel: { color: C.faint, fontSize: 11 },
  projectName: { color: C.text, fontSize: 15, fontWeight: "600" },
  newChat: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 12, borderRadius: R.md },
  newChatTxt: { color: C.text, fontSize: 15, fontWeight: "500" },
  section: { color: C.faint, fontSize: 12, fontWeight: "600", marginTop: 16, marginBottom: 4, marginLeft: 12 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10, borderRadius: R.md },
  itemTxt: { color: C.textSoft, fontSize: 15, flex: 1 },
  busyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.accent, marginLeft: 8 },
  empty: { color: C.faint, fontSize: 14, textAlign: "center", marginTop: 30, paddingHorizontal: 20, lineHeight: 20 },
  footer: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderTopWidth: 1, borderTopColor: C.border, marginTop: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  footName: { color: C.text, fontSize: 14, fontWeight: "500" },
  footSub: { color: C.faint, fontSize: 12 },
});
