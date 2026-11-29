import { decodeBase64 } from "./base64";
import type { Connection } from "./types";

// Formato del código que entrega el bot con /vincular:
//   OCM1-<base64url de {"u":url,"n":usuario,"p":clave,"name":equipo,"bot":usuarioBot}>
// El código puede venir dentro de un mensaje más largo; se busca dentro del texto.
const PATTERN = /OCM1-([A-Za-z0-9_\-+/=]+)/;

export function findPairingCode(text: string): string | null {
  const m = text.match(PATTERN);
  return m ? m[0] : null;
}

export function decodePairingCode(text: string): Connection {
  const m = text.trim().match(PATTERN);
  if (!m) throw new Error("Ese texto no contiene un código de vinculación (empieza con OCM1-).");
  let data: any;
  try {
    data = JSON.parse(decodeBase64(m[1]));
  } catch {
    throw new Error("El código está incompleto o dañado. Cópialo de nuevo desde Telegram.");
  }
  if (!data || typeof data.u !== "string" || !data.u) throw new Error("El código no trae la dirección del servidor.");
  return {
    url: normalizeUrl(data.u),
    username: typeof data.n === "string" && data.n ? data.n : "opencode",
    password: typeof data.p === "string" ? data.p : "",
    name: typeof data.name === "string" ? data.name : undefined,
    bot: typeof data.bot === "string" ? data.bot.replace(/^@/, "") : undefined,
  };
}

export function normalizeUrl(u: string): string {
  let url = u.trim();
  if (!/^https?:\/\//i.test(url)) url = "http://" + url;
  return url.replace(/\/+$/, "");
}
