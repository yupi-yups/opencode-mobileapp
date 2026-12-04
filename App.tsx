import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { clearError, ErrorBoundary, ErrorScreen, installGlobalErrorHandler, useCurrentError } from "./src/ErrorScreen";
import { decodePairingCode, findPairingCode } from "./src/pairing";
import { ChatScreen } from "./src/screens/ChatScreen";
import { PairScreen } from "./src/screens/PairScreen";
import { getState, init, onAppBackground, onAppForeground, pair, showToast, useStore } from "./src/store";
import { C } from "./src/theme";

installGlobalErrorHandler();

// Permite vincular abriendo un enlace opencodemovil://vincular/OCM1-…
async function handleUrl(url: string | null | undefined) {
  if (!url) return;
  const code = findPairingCode(decodeURIComponent(url));
  if (!code) return;
  try {
    await pair(decodePairingCode(code));
  } catch (e: any) {
    showToast(e?.message ?? String(e));
  }
}

export default function App() {
  const ready = useStore((s) => s.ready);
  const conn = useStore((s) => s.conn);
  const error = useCurrentError();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    init().then(async () => {
      if (!getState().conn) handleUrl(await Linking.getInitialURL());
    });
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") onAppForeground();
      else if (st === "background") onAppBackground();
    });
    const link = Linking.addEventListener("url", ({ url }) => handleUrl(url));
    return () => {
      sub.remove();
      link.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {error ? (
          <ErrorScreen
            error={error}
            onRetry={() => {
              clearError();
              setAttempt((n) => n + 1);
            }}
          />
        ) : (
          <ErrorBoundary key={attempt}>
            {!ready ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <ActivityIndicator color={C.muted} />
              </View>
            ) : conn ? (
              <ChatScreen />
            ) : (
              <PairScreen />
            )}
          </ErrorBoundary>
        )}
      </View>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
