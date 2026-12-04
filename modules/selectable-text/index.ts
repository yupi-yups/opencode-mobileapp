import { requireOptionalNativeModule } from "expo";
import { findNodeHandle, Platform } from "react-native";

type Native = {
  attach(viewTag: number, label: string): Promise<boolean>;
  addListener(event: "onQuote", cb: (e: { text: string; viewTag: number }) => void): { remove(): void };
};

// Solo existe en Android (en la vista previa web no hay módulo nativo).
const native = Platform.OS === "android" ? requireOptionalNativeModule<Native>("SelectableText") : null;

export const quoteSupported = !!native;

// Agrega "Citar" al menú de selección del texto indicado.
export function attachQuote(ref: unknown) {
  if (!native || !ref) return;
  let tag: number | null = null;
  try {
    tag = findNodeHandle(ref as any) ?? null;
  } catch {}
  // En la arquitectura nueva, el elemento también expone su número de vista.
  if (tag == null) tag = (ref as any).__nativeTag ?? (ref as any)._nativeTag ?? null;
  if (tag != null) native.attach(tag, "Citar").catch(() => {});
}

export function addQuoteListener(cb: (text: string) => void) {
  if (!native) return { remove() {} };
  return native.addListener("onQuote", (e) => cb(e.text));
}
