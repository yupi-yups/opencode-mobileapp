import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { Connection, ModelRef } from "./types";

const CONN_KEY = "opencode_connection";
const PREFS_KEY = "opencode_prefs_v1";

export type Prefs = {
  model?: ModelRef;
  agent?: string;
  projects: string[]; // carpetas agregadas a mano
  lastDirectory?: string;
  lastSession?: string;
  recentModels: ModelRef[];
};

const defaultPrefs: Prefs = { projects: [], recentModels: [] };

export async function loadConnection(): Promise<Connection | null> {
  try {
    const raw = await SecureStore.getItemAsync(CONN_KEY);
    return raw ? (JSON.parse(raw) as Connection) : null;
  } catch {
    return null;
  }
}

export async function saveConnection(c: Connection | null) {
  if (c) await SecureStore.setItemAsync(CONN_KEY, JSON.stringify(c));
  else await SecureStore.deleteItemAsync(CONN_KEY);
}

export async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return raw ? { ...defaultPrefs, ...JSON.parse(raw) } : { ...defaultPrefs };
  } catch {
    return { ...defaultPrefs };
  }
}

export async function savePrefs(p: Prefs) {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {}
}
