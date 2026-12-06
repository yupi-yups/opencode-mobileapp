// Comandos con "/": los propios de la app y los de opencode.
import { changeDirectory, compactSession, getState, newChat, reloadConfig, resolvePath, runCommand } from "./store";
import type { Command } from "./types";

// Comandos propios de la app (se ejecutan aquí, no en opencode).
export type AppAction = "compact" | "context" | "thinking" | "model" | "new" | "cd" | "reload" | "restart";
export const APP_COMMANDS: (Command & { action: AppAction; aliases: string[]; icon: "contract-outline" | "pie-chart-outline" | "bulb-outline" | "sparkles-outline" | "create-outline" | "folder-open-outline" | "refresh-outline" | "power-outline" })[] = [
  { name: "reload", aliases: ["recargar"], description: "Recargar la configuración de opencode (modelos, agentes, MCP, comandos)", action: "reload", icon: "refresh-outline", builtin: true },
  { name: "restart", aliases: ["reiniciar"], description: "Reiniciar el servicio de opencode en el computador", action: "restart", icon: "power-outline", builtin: true },
  { name: "cd", aliases: ["carpeta", "dir"], description: "Cambiar la carpeta de trabajo sin cambiar de conversación", action: "cd", icon: "folder-open-outline", builtin: true },
  { name: "compactar", aliases: ["compact", "summarize"], description: "Resume la conversación para liberar contexto", action: "compact", icon: "contract-outline", builtin: true },
  { name: "contexto", aliases: ["context"], description: "Ver cuánto contexto se está usando", action: "context", icon: "pie-chart-outline", builtin: true },
  { name: "pensar", aliases: ["thinking", "think", "variant"], description: "Cambiar el nivel de razonamiento", action: "thinking", icon: "bulb-outline", builtin: true },
  { name: "modelo", aliases: ["model", "models"], description: "Cambiar de modelo o de modo", action: "model", icon: "sparkles-outline", builtin: true },
  { name: "nueva", aliases: ["new", "clear"], description: "Empezar una conversación nueva", action: "new", icon: "create-outline", builtin: true },
];

export type CommandHandlers = { openModels: () => void; openContext: () => void; openCd: () => void; confirmRestart?: () => void };

export function runAppAction(action: AppAction, h: CommandHandlers, args = "") {
  switch (action) {
    case "reload":
      return reloadConfig();
    case "restart":
      return h.confirmRestart?.();
    case "cd":
      return args.trim() ? changeDirectory(resolvePath(args)) : h.openCd();
    case "compact":
      return compactSession();
    case "context":
      return h.openContext();
    case "thinking":
    case "model":
      return h.openModels();
    case "new":
      return newChat();
  }
}

// Interpreta un texto que empieza con "/". Devuelve true si era un comando.
export function handleSlash(text: string, h: CommandHandlers): boolean {
  const m = text.trim().match(/^\/(\S+)\s*([\s\S]*)$/);
  if (!m) return false;
  const name = m[1].toLowerCase();
  const args = m[2] ?? "";
  const app = APP_COMMANDS.find((c) => c.name === name || c.aliases.includes(name));
  if (app) {
    runAppAction(app.action, h, args);
    return true;
  }
  const server = getState().commands.find((c) => c.name.toLowerCase() === name);
  if (server) {
    runCommand(server.name, args);
    return true;
  }
  return false;
}

