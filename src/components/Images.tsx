import { Ionicons } from "@expo/vector-icons";
import * as Sharing from "expo-sharing";
import React, { memo, useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isRemote, resolveHome } from "../images";
import { getApi, getState, showToast } from "../store";
import { C, R } from "../theme";

const fileName = (p: string) => decodeURIComponent(p.split(/[/?#]/).filter(Boolean).pop() ?? p);

type Loaded = { status: "loading" } | { status: "ok"; uri: string; ratio?: number } | { status: "error"; message: string };

// Recuerda las imágenes ya cargadas para no volver a pedirlas al desplazarse.
const memory = new Map<string, Loaded>();

function useImage(path: string, keyId: string, baseDir?: string) {
  const id = path + "|" + keyId;
  const [state, setState] = useState<Loaded>(() => memory.get(id) ?? { status: "loading" });
  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      let uri: string;
      if (isRemote(path)) uri = path;
      else {
        const api = getApi();
        if (!api) throw new Error("Sin conexión");
        uri = await api.fetchImage(resolveHome(path, getState().home), keyId, baseDir);
      }
      const next: Loaded = { status: "ok", uri };
      memory.set(id, next);
      setState(next);
    } catch (e: any) {
      const next: Loaded = { status: "error", message: e?.message ?? "No se pudo abrir" };
      setState(next);
    }
  }, [id, path, keyId, baseDir]);
  useEffect(() => {
    if (!memory.has(id)) load();
  }, [id, load]);
  const setRatio = (ratio: number) =>
    setState((st) => {
      if (st.status !== "ok" || st.ratio === ratio) return st;
      const next = { ...st, ratio };
      memory.set(id, next);
      return next;
    });
  return { state, retry: load, setRatio };
}

const Thumb = memo(function Thumb({ path, keyId, baseDir, onOpen }: { path: string; keyId: string; baseDir?: string; onOpen: (uri: string, path: string) => void }) {
  const { state, retry, setRatio } = useImage(path, keyId, baseDir);
  const uri = state.status === "ok" ? state.uri : null;
  const hasRatio = state.status === "ok" && !!state.ratio;
  useEffect(() => {
    if (!uri || hasRatio) return;
    Image.getSize(uri, (w, h) => w && h && setRatio(Math.max(0.6, Math.min(2.2, w / h))), () => {});
  }, [uri, hasRatio]);
  if (state.status === "loading")
    return (
      <View style={[s.thumb, s.center]}>
        <ActivityIndicator color={C.muted} />
        <Text style={s.thumbName} numberOfLines={1}>
          {fileName(path)}
        </Text>
      </View>
    );
  if (state.status === "error")
    return (
      <Pressable style={s.errRow} onPress={retry}>
        <Ionicons name="image-outline" size={16} color={C.faint} />
        <Text style={s.errTxt} numberOfLines={1}>
          {fileName(path)}: {state.message}
        </Text>
        <Ionicons name="refresh" size={15} color={C.muted} />
      </Pressable>
    );
  return (
    <Pressable onPress={() => onOpen(state.uri, path)} style={s.imgWrap}>
      <Image
        source={{ uri: state.uri }}
        style={[s.img, { aspectRatio: state.ratio ?? 4 / 3 }]}
        resizeMode="cover"
        onLoad={(e) => {
          const { width, height } = e.nativeEvent.source ?? {};
          if (width && height) setRatio(Math.max(0.6, Math.min(2.2, width / height)));
        }}
        onError={() => showToast("No se pudo mostrar " + fileName(path))}
      />
      <View style={s.caption}>
        <Ionicons name="image-outline" size={12} color="#fff" />
        <Text style={s.captionTxt} numberOfLines={1}>
          {fileName(path)}
        </Text>
      </View>
    </Pressable>
  );
});

// Imágenes encontradas en un mensaje, mostradas como miniaturas.
export const ImageAttachments = memo(function ImageAttachments({ paths, keyId, baseDir }: { paths: string[]; keyId: string; baseDir?: string }) {
  const [open, setOpen] = useState<{ uri: string; path: string } | null>(null);
  if (!paths.length) return null;
  return (
    <View style={s.list}>
      {paths.map((p) => (
        <Thumb key={p} path={p} keyId={keyId} baseDir={baseDir} onOpen={(uri, path) => setOpen({ uri, path })} />
      ))}
      <ImageViewer image={open} onClose={() => setOpen(null)} />
    </View>
  );
});

function ImageViewer({ image, onClose }: { image: { uri: string; path: string } | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [zoom, setZoom] = useState(false);
  useEffect(() => setZoom(false), [image]);
  const share = async () => {
    if (!image) return;
    try {
      if (isRemote(image.uri)) return showToast("Mantén presionado el enlace para abrirlo en el navegador.");
      if (!(await Sharing.isAvailableAsync())) return showToast("Compartir no está disponible en este teléfono.");
      await Sharing.shareAsync(image.uri, { dialogTitle: fileName(image.path) });
    } catch (e: any) {
      showToast(e?.message ?? "No se pudo compartir");
    }
  };
  return (
    <Modal visible={!!image} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={s.viewer}>
        {image && (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={zoom ? undefined : { flex: 1 }}
            horizontal={false}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
          >
            <ScrollView horizontal contentContainerStyle={zoom ? undefined : { flex: 1 }} scrollEnabled={zoom}>
              <Pressable onPress={() => setZoom((z) => !z)} style={zoom ? undefined : { flex: 1 }}>
                <Image
                  source={{ uri: image.uri }}
                  resizeMode="contain"
                  style={zoom ? { width: 1600, height: 1600 } : s.full}
                />
              </Pressable>
            </ScrollView>
          </ScrollView>
        )}
        <View style={[s.viewerBar, { paddingTop: insets.top + 8 }]}>
          <Pressable onPress={onClose} hitSlop={12} style={s.viewerBtn}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={s.viewerTitle} numberOfLines={1}>
            {image ? fileName(image.path) : ""}
          </Text>
          <Pressable onPress={share} hitSlop={12} style={s.viewerBtn}>
            <Ionicons name="share-outline" size={22} color="#fff" />
          </Pressable>
        </View>
        <Text style={[s.viewerHint, { paddingBottom: insets.bottom + 12 }]}>
          {zoom ? "Toca para ajustar a la pantalla" : "Toca la imagen para verla en tamaño grande"}
        </Text>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  list: { gap: 8, marginBottom: 10 },
  thumb: { height: 160, borderRadius: R.md, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, gap: 8 },
  center: { alignItems: "center", justifyContent: "center" },
  thumbName: { color: C.faint, fontSize: 12, maxWidth: "80%" },
  imgWrap: { borderRadius: R.md, overflow: "hidden", borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, maxWidth: 420 },
  img: { width: "100%", maxHeight: 340 },
  caption: {
    position: "absolute",
    left: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: R.pill,
    maxWidth: "85%",
  },
  captionTxt: { color: "#fff", fontSize: 11 },
  errRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 9, borderRadius: R.md, borderWidth: 1, borderColor: C.border },
  errTxt: { color: C.faint, fontSize: 12, flex: 1 },
  viewer: { flex: 1, backgroundColor: "#000" },
  full: { flex: 1, width: "100%", height: "100%" },
  viewerBar: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: "rgba(0,0,0,0.5)" },
  viewerBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  viewerTitle: { color: "#fff", fontSize: 15, fontWeight: "600", flex: 1, textAlign: "center" },
  viewerHint: { position: "absolute", bottom: 0, left: 0, right: 0, textAlign: "center", color: "rgba(255,255,255,0.6)", fontSize: 12 },
});
