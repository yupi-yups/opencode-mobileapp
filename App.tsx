import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { ActivityIndicator, AppState, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChatScreen } from "./src/screens/ChatScreen";
import { PairScreen } from "./src/screens/PairScreen";
import { init, onAppForeground, useStore } from "./src/store";
import { C } from "./src/theme";

export default function App() {
  const ready = useStore((s) => s.ready);
  const conn = useStore((s) => s.conn);

  useEffect(() => {
    init();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") onAppForeground();
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {!ready ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator color={C.muted} />
          </View>
        ) : conn ? (
          <ChatScreen />
        ) : (
          <PairScreen />
        )}
      </View>
    </SafeAreaProvider>
  );
}
