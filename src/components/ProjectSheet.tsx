import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { addProject, createProjectFolder, getApi, projectList, removeProject, selectProject, useStore } from "../store";
import { C, R } from "../theme";
import type { FileEntry } from "../types";
import { Sheet } from "./Sheet";
import { Button, Field, Row } from "./ui";

export const baseName = (p: string) => p.replace(/\/+$/, "").split("/").pop() || p;

// Título limpio para mostrar: sin el nombre automático en inglés ni símbolos de Markdown.
export function displayTitle(title?: string) {
  const t = (title ?? "").replace(/[*_`#>]/g, "").trim();
  if (!t || /^(new session|child session)\b/i.test(t)) return "Nueva conversación";
  return t;
}

function prettyPath(p: string, home?: string) {
  return home && p.startsWith(home) ? "~" + p.slice(home.length) : p;
}

function parentOf(p: string) {
  const parts = p.replace(/\/+$/, "").split("/");
  parts.pop();
  return parts.join("/") || "/";
}

export function FolderBrowser({ start, onPick, pickLabel }: { start: string; onPick: (dir: string) => void; pickLabel: string }) {
  const home = useStore((s) => s.home);
  const [dir, setDir] = useState(start);
  const [items, setItems] = useState<FileEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    setError(null);
    getApi()
      ?.listDir(dir)
      .then((list) => {
        if (!alive) return;
        setItems(list.filter((f) => f.type === "directory" && !f.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [dir]);
  return (
    <View style={{ flex: 1 }}>
      <View style={s.crumb}>
        <Pressable onPress={() => setDir(parentOf(dir))} hitSlop={8} disabled={dir === "/"} style={{ opacity: dir === "/" ? 0.3 : 1 }}>
          <Ionicons name="arrow-up" size={18} color={C.text} />
        </Pressable>
        <Text style={s.crumbTxt} numberOfLines={1}>
          {prettyPath(dir, home)}
        </Text>
      </View>
      {error ? (
        <Text style={s.err}>{error}</Text>
      ) : !items ? (
        <ActivityIndicator color={C.muted} style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(f) => f.absolute}
          style={{ flex: 1 }}
          ListEmptyComponent={<Text style={s.empty}>Sin subcarpetas</Text>}
          renderItem={({ item }) => <Row icon="folder-outline" title={item.name} onPress={() => setDir(item.absolute)} right={<Ionicons name="chevron-forward" size={16} color={C.faint} />} />}
        />
      )}
      <View style={{ paddingTop: 10 }}>
        <Button title={pickLabel} icon="checkmark" onPress={() => onPick(dir)} />
      </View>
    </View>
  );
}

export function ProjectSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const home = useStore((s) => s.home);
  const current = useStore((s) => s.directory);
  const projects = useStore(projectList);
  const savedProjects = useStore((s) => s.prefs.projects);
  const [mode, setMode] = useState<"list" | "new" | "open" | "parent">("list");
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setMode("list");
      setName("");
    }
  }, [visible]);

  const parentDir = parent ?? home ?? "/";

  const create = async () => {
    setBusy(true);
    try {
      await createProjectFolder(parentDir, name);
      onClose();
    } catch (e: any) {
      Alert.alert("No se pudo crear", e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      tall={mode !== "new"}
      title={mode === "list" ? "Proyectos" : mode === "new" ? "Nuevo proyecto" : mode === "open" ? "Abrir carpeta" : "Ubicación"}
    >
      {mode === "list" && (
        <View style={{ flex: 1 }}>
          <View style={s.actions}>
            <Pressable style={s.action} onPress={() => setMode("new")}>
              <Ionicons name="add-circle-outline" size={22} color={C.accent} />
              <Text style={s.actionTxt}>Nuevo proyecto</Text>
            </Pressable>
            <Pressable style={s.action} onPress={() => setMode("open")}>
              <Ionicons name="folder-open-outline" size={22} color={C.accent} />
              <Text style={s.actionTxt}>Abrir carpeta</Text>
            </Pressable>
          </View>
          <FlatList
            data={projects}
            keyExtractor={(p) => p.directory}
            style={{ flex: 1 }}
            renderItem={({ item }) => (
              <Row
                icon="folder-outline"
                title={baseName(item.directory)}
                subtitle={prettyPath(item.directory, home)}
                active={item.directory === current}
                onPress={() => {
                  selectProject(item.directory);
                  onClose();
                }}
                onLongPress={
                  savedProjects.includes(item.directory)
                    ? () =>
                        Alert.alert("Quitar de la lista", `¿Quitar "${baseName(item.directory)}" de la lista? La carpeta no se borra.`, [
                          { text: "Cancelar", style: "cancel" },
                          { text: "Quitar", style: "destructive", onPress: () => removeProject(item.directory) },
                        ])
                    : undefined
                }
              />
            )}
            ListEmptyComponent={<Text style={s.empty}>Aún no hay proyectos. Crea uno o abre una carpeta.</Text>}
          />
        </View>
      )}

      {mode === "new" && (
        <View>
          <Field label="Nombre" value={name} onChangeText={setName} placeholder="mi-proyecto" autoFocus />
          <Text style={s.label}>Se creará en</Text>
          <Pressable style={s.parentBox} onPress={() => setMode("parent")}>
            <Ionicons name="folder-outline" size={18} color={C.muted} />
            <Text style={s.parentTxt} numberOfLines={1}>
              {prettyPath(parentDir, home)}/{name.trim() || "…"}
            </Text>
            <Text style={s.change}>Cambiar</Text>
          </Pressable>
          <View style={{ height: 16 }} />
          <Button title="Crear proyecto" icon="add" onPress={create} loading={busy} disabled={!name.trim()} />
          <View style={{ height: 8 }} />
          <Button title="Volver" kind="ghost" onPress={() => setMode("list")} />
        </View>
      )}

      {mode === "parent" && (
        <FolderBrowser
          start={parentDir}
          pickLabel="Crear aquí"
          onPick={(d) => {
            setParent(d);
            setMode("new");
          }}
        />
      )}

      {mode === "open" && (
        <FolderBrowser
          start={home ?? "/"}
          pickLabel="Usar esta carpeta"
          onPick={(d) => {
            addProject(d);
            onClose();
          }}
        />
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: "row", gap: 10, marginBottom: 12 },
  action: { flex: 1, backgroundColor: C.elevated, borderRadius: R.md, padding: 14, gap: 8, borderWidth: 1, borderColor: C.border },
  actionTxt: { color: C.text, fontSize: 14, fontWeight: "600" },
  empty: { color: C.muted, textAlign: "center", marginTop: 24, paddingHorizontal: 20, lineHeight: 20 },
  crumb: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, paddingVertical: 10, backgroundColor: C.elevated, borderRadius: R.md, marginBottom: 6 },
  crumbTxt: { color: C.textSoft, fontSize: 14, flex: 1 },
  err: { color: C.danger, marginTop: 16, textAlign: "center" },
  label: { color: C.muted, fontSize: 13, marginBottom: 6, marginLeft: 2 },
  parentBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.input, borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: 12 },
  parentTxt: { color: C.textSoft, flex: 1, fontSize: 14 },
  change: { color: C.accent, fontSize: 14, fontWeight: "600" },
});
