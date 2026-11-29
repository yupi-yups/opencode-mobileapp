#!/usr/bin/env node
// Genera el código de vinculación (OCM1-…) para la app OpenCode Móvil.
// Ejecútalo en el computador donde corre opencode:
//
//   node generar-codigo.mjs
//
// Lee la misma configuración que "opencode serve":
//   OPENCODE_SERVER_PASSWORD   contraseña del servidor (obligatoria para usarlo fuera de casa)
//   OPENCODE_SERVER_USERNAME   usuario (por defecto "opencode")
//   OPENCODE_PORT              puerto (por defecto 4096)
//   OPENCODE_PUBLIC_URL        dirección completa a usar, si quieres fijarla a mano
//   TELEGRAM_BOT_USERNAME      usuario de tu bot, para que la app tenga un botón "Abrir bot"
//
// También se puede importar desde el bot de Telegram:
//   import { crearCodigo } from "./generar-codigo.mjs";

import { execSync } from "node:child_process";
import os from "node:os";
import { pathToFileURL } from "node:url";

function tailscaleIp() {
  try {
    const out = execSync("tailscale ip -4", { stdio: ["ignore", "pipe", "ignore"], timeout: 3000 }).toString().trim();
    return out.split("\n")[0] || null;
  } catch {
    return null;
  }
}

function lanIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  return null;
}

export function crearCodigo(opciones = {}) {
  const port = opciones.port ?? process.env.OPENCODE_PORT ?? "4096";
  const url =
    opciones.url ??
    process.env.OPENCODE_PUBLIC_URL ??
    `http://${tailscaleIp() ?? lanIp() ?? "127.0.0.1"}:${port}`;
  const datos = {
    u: url,
    n: opciones.username ?? process.env.OPENCODE_SERVER_USERNAME ?? "opencode",
    p: opciones.password ?? process.env.OPENCODE_SERVER_PASSWORD ?? "",
    name: opciones.name ?? os.hostname(),
    bot: opciones.bot ?? process.env.TELEGRAM_BOT_USERNAME ?? undefined,
  };
  return { codigo: "OCM1-" + Buffer.from(JSON.stringify(datos)).toString("base64url"), url, conClave: !!datos.p };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { codigo, url, conClave } = crearCodigo();
  console.log("\nServidor: " + url);
  if (!conClave) console.log("⚠  Sin contraseña: define OPENCODE_SERVER_PASSWORD antes de iniciar opencode.");
  console.log("\nCopia este código en la app OpenCode Móvil:\n");
  console.log(codigo + "\n");
}
