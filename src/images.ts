// Detecta imágenes mencionadas en la conversación y las descarga desde opencode.
import { Directory, File, Paths } from "expo-file-system";
import type { Message } from "./types";

const EXT = "png|jpe?g|webp|gif|bmp";
// Rutas absolutas (/…), del home (~/…) o enlaces web que terminan en una extensión de imagen.
const END = String.raw`(?=$|[\s"'\x60)\],;:!?<]|\.(?:\s|$))`;
const PATH_RE = new RegExp(
  String.raw`(?:^|[\s"'\x60(\[=:>])((?:https?:\/\/[^\s"'\x60<>()|]*?\.(?:${EXT})(?:\?[^\s"'\x60<>()]*)?)|(?:~\/|\/)[^\s"'\x60<>()|;,]*?\.(?:${EXT}))` + END,
  "gi",
);
// Rutas entre comillas, que pueden tener espacios: "/root/mi foto.png"
const QUOTED_RE = new RegExp(String.raw`(["'\x60])((?:~\/|\/)[^"'\x60\n]*?\.(?:${EXT}))\1`, "gi");

export function findImagePaths(text: string): string[] {
  const out: string[] = [];
  if (!text) return out;
  for (const m of text.matchAll(QUOTED_RE)) if (!out.includes(m[2])) out.push(m[2]);
  for (const m of text.matchAll(PATH_RE)) {
    const p = m[1];
    if (p.startsWith("//") || out.some((q) => q.startsWith(p) || p.startsWith(q))) continue;
    out.push(p);
  }
  return out;
}

// Todas las imágenes de un mensaje: texto, comandos y resultados de herramientas.
export function imagesInMessage(msg: Message, max = 6): string[] {
  const found: string[] = [];
  const add = (t?: unknown) => {
    if (typeof t !== "string") return;
    for (const p of findImagePaths(t)) if (!found.includes(p) && found.length < max) found.push(p);
  };
  for (const p of msg.parts) {
    if (p.type === "text" && !p.synthetic) add(p.text);
    if (p.type === "file") add(p.url?.startsWith("file://") ? p.url.slice(7) : p.url);
    if (p.type === "tool") {
      const inp = (p.state?.input ?? {}) as Record<string, unknown>;
      for (const v of Object.values(inp)) add(typeof v === "string" ? v : undefined);
      add(p.state?.output?.slice(0, 20000));
    }
  }
  return found;
}

export const isRemote = (p: string) => /^https?:\/\//i.test(p);

export function resolveHome(p: string, home?: string) {
  if (p.startsWith("~/")) return (home ?? "/root").replace(/\/+$/, "") + p.slice(1);
  return p;
}

export function splitPath(p: string) {
  const i = p.lastIndexOf("/");
  return { dir: p.slice(0, i) || "/", name: p.slice(i + 1) };
}

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

let dir: Directory | null = null;
function cacheDir() {
  if (!dir) {
    dir = new Directory(Paths.cache, "imagenes");
    try {
      if (!dir.exists) dir.create({ intermediates: true });
    } catch {}
  }
  return dir;
}

export function cacheFileFor(path: string, key: string) {
  const ext = (path.match(/\.([a-z0-9]+)$/i)?.[1] ?? "img").toLowerCase();
  return new File(cacheDir(), `${hash(path + "|" + key)}.${ext}`);
}

export { File };
