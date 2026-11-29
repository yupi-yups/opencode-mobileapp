import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import { setAgent, setModel, useStore } from "../store";
import { C, R } from "../theme";
import type { ModelRef } from "../types";
import { Sheet } from "./Sheet";

export function modelName(providers: { id: string; models: Record<string, { name: string }> }[], m?: ModelRef) {
  if (!m) return "Elegir modelo";
  const p = providers.find((x) => x.id === m.providerID);
  return p?.models[m.modelID]?.name ?? m.modelID;
}

const AGENT_LABEL: Record<string, { label: string; desc: string }> = {
  build: { label: "Construir", desc: "Puede editar archivos y ejecutar comandos" },
  plan: { label: "Planificar", desc: "Solo analiza y propone, no cambia nada" },
};

export function ModelPicker({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const providers = useStore((s) => s.providers);
  const current = useStore((s) => s.model);
  const recent = useStore((s) => s.prefs.recentModels);
  const agents = useStore((s) => s.agents);
  const agent = useStore((s) => s.agent);
  const [q, setQ] = useState("");

  const sections = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out: { title: string; data: { ref: ModelRef; name: string; provider: string }[] }[] = [];
    if (!needle && recent.length) {
      const data = recent
        .map((r) => {
          const p = providers.find((x) => x.id === r.providerID);
          const m = p?.models[r.modelID];
          return p && m ? { ref: r, name: m.name, provider: p.name } : null;
        })
        .filter(Boolean) as { ref: ModelRef; name: string; provider: string }[];
      if (data.length) out.push({ title: "Recientes", data });
    }
    for (const p of providers) {
      const data = Object.values(p.models)
        .filter((m) => !needle || m.name.toLowerCase().includes(needle) || m.id.toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle))
        .map((m) => ({ ref: { providerID: p.id, modelID: m.id }, name: m.name, provider: p.name }));
      if (data.length) out.push({ title: p.name, data });
    }
    return out;
  }, [providers, recent, q]);

  const agentList = agents.length ? agents : [{ name: "build", mode: "primary" }, { name: "plan", mode: "primary" }];

  return (
    <Sheet visible={visible} onClose={onClose} title="Modelo y modo" tall>
      <View style={s.agents}>
        {agentList.map((a) => {
          const meta = AGENT_LABEL[a.name] ?? { label: a.name, desc: a.description ?? "" };
          const on = a.name === agent;
          return (
            <Pressable key={a.name} onPress={() => setAgent(a.name)} style={[s.agent, on && s.agentOn]}>
              <Text style={[s.agentTitle, on && { color: C.text }]}>{meta.label}</Text>
              {!!meta.desc && (
                <Text style={s.agentDesc} numberOfLines={2}>
                  {meta.desc}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={s.search}>
        <Ionicons name="search" size={16} color={C.faint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Buscar modelo" placeholderTextColor={C.faint} style={s.searchInput} autoCorrect={false} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(it, i) => it.ref.providerID + "/" + it.ref.modelID + i}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        renderSectionHeader={({ section }) => <Text style={s.section}>{section.title}</Text>}
        renderItem={({ item }) => {
          const on = current?.providerID === item.ref.providerID && current?.modelID === item.ref.modelID;
          return (
            <Pressable
              onPress={() => {
                setModel(item.ref);
                onClose();
              }}
              style={({ pressed }) => [s.item, (on || pressed) && { backgroundColor: C.elevated }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={s.itemName}>{item.name}</Text>
                <Text style={s.itemProv}>{item.provider}</Text>
              </View>
              {on && <Ionicons name="checkmark" size={20} color={C.accent} />}
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={s.empty}>{providers.length ? "Sin resultados" : "Cargando modelos…"}</Text>}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  agents: { flexDirection: "row", gap: 8, marginBottom: 12 },
  agent: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: R.md, padding: 10 },
  agentOn: { borderColor: C.accent, backgroundColor: C.accentSoft },
  agentTitle: { color: C.textSoft, fontWeight: "600", fontSize: 14 },
  agentDesc: { color: C.muted, fontSize: 12, marginTop: 3, lineHeight: 16 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: C.input,
    borderRadius: R.md,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.border,
    marginBottom: 6,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 10 },
  section: { color: C.faint, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 14, marginBottom: 4, marginLeft: 8 },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 10, borderRadius: R.md },
  itemName: { color: C.text, fontSize: 15 },
  itemProv: { color: C.faint, fontSize: 12, marginTop: 1 },
  empty: { color: C.muted, textAlign: "center", marginTop: 30 },
});
