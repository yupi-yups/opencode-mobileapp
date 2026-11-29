import { Platform } from "react-native";

export const C = {
  bg: "#0E0E10",
  surface: "#18181B",
  elevated: "#222226",
  input: "#1D1D21",
  border: "#2A2A2F",
  borderStrong: "#3A3A40",
  text: "#EDEDEF",
  textSoft: "#C9C9CE",
  muted: "#8E8E96",
  faint: "#5E5E66",
  accent: "#E8825A",
  accentSoft: "rgba(232,130,90,0.14)",
  userBubble: "#26262B",
  danger: "#F26B6B",
  dangerSoft: "rgba(242,107,107,0.12)",
  ok: "#5CC98A",
  codeBg: "#141417",
  overlay: "rgba(0,0,0,0.55)",
};

export const mono = Platform.select({ android: "monospace", ios: "Menlo", default: "monospace" });

export const R = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 };
