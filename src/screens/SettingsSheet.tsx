import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";
import { Sheet } from "../components/Sheet";
import { Button } from "../components/ui";
import { unpair, useStore } from "../store";
import { C, R } from "../theme";

export function SettingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const conn = useStore((s) => s.conn);
  const online = useStore((s) => s.online);
  return (
    <Sheet visible={visible} onClose={onClose} title="Conexión">
      <View style={s.card}>
        <View style={s.row}>
          <Ionicons name="desktop-outline" size={18} color={C.muted} />
          <Text style={s.label}>Equipo</Text>
          <Text style={s.value} numberOfLines={1}>
            {conn?.name || "Mi computador"}
          </Text>
        </View>
        <View style={s.row}>
          <Ionicons name="globe-outline" size={18} color={C.muted} />
          <Text style={s.label}>Servidor</Text>
          <Text style={s.value} numberOfLines={1}>
            {conn?.url}
          </Text>
        </View>
        <View style={s.row}>
          <Ionicons name="pulse-outline" size={18} color={C.muted} />
          <Text style={s.label}>Estado</Text>
          <Text style={[s.value, { color: online ? C.ok : C.muted }]}>{online ? "Conectado" : "Reconectando…"}</Text>
        </View>
        {conn?.bot ? (
          <View style={s.row}>
            <Ionicons name="paper-plane-outline" size={18} color={C.muted} />
            <Text style={s.label}>Bot</Text>
            <Text style={s.value}>@{conn.bot}</Text>
          </View>
        ) : null}
      </View>
      {conn?.bot ? (
        <>
          <Button title="Abrir el bot en Telegram" kind="secondary" icon="paper-plane-outline" onPress={() => Linking.openURL(`https://t.me/${conn.bot}`)} />
          <View style={{ height: 8 }} />
        </>
      ) : null}
      <Button
        title="Desvincular"
        kind="danger"
        icon="unlink-outline"
        onPress={() =>
          Alert.alert("Desvincular", "La app olvidará este computador. Para volver a conectarte, envía /vincular a tu bot.", [
            { text: "Cancelar", style: "cancel" },
            {
              text: "Desvincular",
              style: "destructive",
              onPress: () => {
                onClose();
                unpair();
              },
            },
          ])
        }
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: C.elevated, borderRadius: R.md, paddingHorizontal: 14, paddingVertical: 4, marginBottom: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11 },
  label: { color: C.muted, fontSize: 14, width: 70 },
  value: { color: C.text, fontSize: 14, flex: 1, textAlign: "right" },
});
