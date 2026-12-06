import { useRef, useSyncExternalStore } from "react";
import { Api, type AppEvent, type OpencodeApi } from "./api";
import { EventStream } from "./events";
import { ApiV2, detectVersion } from "./v2";
import { loadCache, loadConnection, loadPrefs, saveConnection, savePrefs, storeCache, type Prefs } from "./storage";
import type {
  Agent,
  Command,
  Connection,
  Message,
  ModelRef,
  Part,
  PermissionRequest,
  Provider,
  QuestionRequest,
  Session,
} from "./types";

export type State = {
  ready: boolean;
  conn: Connection | null;
  online: boolean;
  home?: string;
  sessions: Record<string, Session>;
  sessionsLoaded: boolean;
  messages: Record<string, Message[]>;
  loadingMessages: Record<string, boolean>;
  status: Record<string, string>;
  errors: Record<string, string | undefined>;
  permissions: Record<string, PermissionRequest>;
  questions: Record<string, QuestionRequest>;
  providers: Provider[];
  commands: Command[];
  agents: Agent[];
  prefs: Prefs;
  model?: ModelRef;
  agent: string;
  directory?: string;
  sessionId?: string;
  toast?: string;
  restarting?: boolean;
};

let state: State = {
  ready: false,
  conn: null,
  online: false,
  sessions: {},
  sessionsLoaded: false,
  messages: {},
  loadingMessages: {},
  status: {},
  errors: {},
  permissions: {},
  questions: {},
  providers: [],
  commands: [],
  agents: [],
  prefs: { projects: [], recentModels: [] },
  agent: "build",
};

const listeners = new Set<() => void>();
function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}
export const getState = () => state;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

// El resultado se guarda mientras el estado no cambie, para que un selector que
// arma un arreglo u objeto nuevo no provoque renderizados infinitos.
export function useStore<T>(selector: (s: State) => T): T {
  const cache = useRef<{ s: State; sel: (s: State) => T; v: T } | null>(null);
  return useSyncExternalStore(subscribe, () => {
    const c = cache.current;
    if (c && c.s === state && c.sel === selector) return c.v;
    const v = selector(state);
    cache.current = { s: state, sel: selector, v };
    return v;
  });
}

let api: OpencodeApi | null = null;
let stream: EventStream | null = null;
export const getApi = () => api;

function updatePrefs(patch: Partial<Prefs>) {
  const prefs = { ...state.prefs, ...patch };
  set({ prefs });
  savePrefs(prefs);
}

export function showToast(msg: string) {
  set({ toast: msg });
  setTimeout(() => {
    if (state.toast === msg) set({ toast: undefined });
  }, 3500);
}

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

// ---------- Arranque y vinculación ----------

export async function init() {
  const [conn, prefs, cache] = await Promise.all([loadConnection(), loadPrefs(), loadCache()]);
  set({
    prefs,
    model: prefs.model,
    agent: prefs.agent ?? "build",
    directory: prefs.lastDirectory,
  });
  // Muestra al instante lo último que viste mientras se conecta con opencode.
  if (conn && cache && cache.url === conn.url) {
    set({
      sessions: cache.sessions,
      sessionsLoaded: true,
      home: cache.home,
      sessionId: prefs.lastSession && cache.sessions[prefs.lastSession] ? prefs.lastSession : undefined,
      messages: cache.messages,
      providers: cache.providers ?? [],
      commands: cache.commands ?? [],
      agents: cache.agents ?? [],
    });
  }
  if (conn) {
    connect(conn);
    // Revisa en segundo plano si opencode cambió de versión desde que se vinculó.
    detectVersion(new Api(conn))
      .then(async (v) => {
        if (v !== conn.apiVersion && getState().conn?.url === conn.url) {
          const updated = { ...conn, apiVersion: v };
          await saveConnection(updated);
          connect(updated);
        }
      })
      .catch(() => {});
  }
  set({ ready: true });
}

function makeApi(conn: Connection): OpencodeApi {
  return conn.apiVersion === 2 ? new ApiV2(conn) : new Api(conn);
}

// Detecta la versión de opencode y comprueba que la contraseña funcione.
export async function testConnection(conn: Connection): Promise<Connection> {
  const apiVersion = await detectVersion(new Api(conn));
  const full = { ...conn, apiVersion };
  const a = makeApi(full);
  const h = await a.health();
  if (!h?.healthy) throw new Error("El servidor respondió, pero no parece ser opencode.");
  // Prueba también una ruta protegida para validar la contraseña.
  await a.pathInfo();
  return full;
}

export async function pair(conn: Connection) {
  const full = await testConnection(conn);
  await saveConnection(full);
  connect(full);
}

export async function unpair() {
  if (poller) clearInterval(poller);
  poller = null;
  stream?.stop();
  stream = null;
  storeCache(null);
  api = null;
  await saveConnection(null);
  set({
    conn: null,
    online: false,
    sessions: {},
    sessionsLoaded: false,
    messages: {},
    status: {},
    errors: {},
    permissions: {},
    questions: {},
    providers: [],
    agents: [],
    sessionId: undefined,
  });
}

// Plan B: si mientras opencode trabaja no llegan eventos en vivo (por ejemplo,
// porque un proxy los retiene), revisamos la conversación cada pocos segundos.
let lastEventAt = 0;
let poller: ReturnType<typeof setInterval> | null = null;
function startPoller() {
  if (poller) clearInterval(poller);
  poller = setInterval(async () => {
    const sid = state.sessionId;
    if (!api || !sid || state.status[sid] !== "busy") return;
    if (Date.now() - lastEventAt < 8000) return;
    await loadMessages(sid, true);
    if (api instanceof ApiV2) {
      const busyIds = await api.busySessions().catch(() => null);
      if (busyIds && !busyIds.includes(sid)) set((st) => ({ status: { ...st.status, [sid]: "idle" } }));
    }
  }, 5000);
}

let cacheTimer: ReturnType<typeof setTimeout> | null = null;
function saveCache() {
  if (cacheTimer) clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => {
    const st = state;
    if (!st.conn) return;
    const messages: Record<string, Message[]> = {};
    const sid = st.sessionId;
    if (sid && st.messages[sid]) messages[sid] = trimForCache(st.messages[sid]);
    storeCache({
      url: st.conn.url,
      home: st.home,
      sessions: st.sessions,
      messages,
      providers: st.providers,
      commands: st.commands,
      agents: st.agents,
    });
  }, 400);
}

// Guarda solo lo necesario para mostrar la conversación al abrir (sin salidas enormes).
function trimForCache(msgs: Message[]): Message[] {
  return msgs
    .filter((m) => !m.info.id.startsWith("local-"))
    .slice(-60)
    .map((m) => ({
      info: m.info,
      parts: m.parts.map((p) =>
        p.type === "tool" && p.state?.output && p.state.output.length > 4000
          ? { ...p, state: { ...p.state, output: p.state.output.slice(0, 4000) + "\n…" } }
          : p,
      ),
    }));
}

function connect(conn: Connection) {
  api = makeApi(conn);
  set({ conn });
  startPoller();
  stream?.stop();
  stream = new EventStream(api, (e) => {
    if (e.type !== "server.connected") lastEventAt = Date.now();
    handleEvent(e);
  }, (online) => {
    const was = state.online;
    set({ online });
    if (online && !was) resync();
  });
  stream.start();
  resync();
}

// Recarga todo lo importante (al conectar, reconectar o volver a la app).
// Recarga en paralelo lo importante (antes era en serie y tardaba varios segundos).
export async function resync() {
  if (!api) return;
  const a = api;
  const jobs: Promise<unknown>[] = [refreshSessions()];
  if (state.sessionId) jobs.push(loadMessages(state.sessionId, true));
  const path = state.home
    ? Promise.resolve()
    : a
        .pathInfo()
        .then((p) => {
          set({ home: p.home });
          if (!state.directory) set({ directory: p.directory });
        })
        .catch(() => {});
  jobs.push(path);
  await path;
  const dir = state.directory;
  if (dir) {
    loadMeta(dir);
    loadPending(dir);
  }
  await Promise.all(jobs);
}

let backgroundAt = 0;
export function onAppBackground() {
  backgroundAt = Date.now();
  saveCache();
}

// Al volver a la app: si la conexión en vivo sigue sana no se toca; si no, se reconecta
// de inmediato y se recarga en paralelo la conversación abierta.
export function onAppForeground() {
  if (!api) return;
  const away = backgroundAt ? Date.now() - backgroundAt : 0;
  backgroundAt = 0;
  if (stream?.healthy() && away < 20000) {
    if (state.sessionId && away > 3000) loadMessages(state.sessionId, true);
    return;
  }
  stream?.restart();
  if (state.sessionId) loadMessages(state.sessionId, true);
  refreshSessions();
}

export async function refreshSessions() {
  if (!api) return;
  try {
    const list = await api.listSessions();
    const sessions: Record<string, Session> = {};
    for (const s of list) if (s?.id && !s.parentID && !s.time?.archived) sessions[s.id] = s;
    set({ sessions, sessionsLoaded: true });
    saveCache();
    if (api instanceof ApiV2) {
      api
        .busySessions()
        .then((ids) => set((st) => ({ status: { ...st.status, ...Object.fromEntries(ids.map((i) => [i, "busy"])) } })))
        .catch(() => {});
    }
    if (!state.prefs.lastDirectory && !state.directory && list[0]) set({ directory: list[0].directory });
  } catch (e) {
    set({ sessionsLoaded: true });
    showToast(errMsg(e));
  }
}

async function loadMeta(directory: string) {
  if (!api) return;
  try {
    api
      .commands(directory)
      .then((commands) => set({ commands }))
      .catch(() => set({ commands: [] }));
    const [{ providers, defaults }, agents] = await Promise.all([api.providers(directory), api.agents(directory)]);
    set({ providers, agents: agents.filter((a) => a.mode !== "subagent" && !a.hidden) });
    if (!state.model) {
      const p = providers.find((x) => defaults[x.id] && x.models[defaults[x.id]]) ?? providers[0];
      if (p) {
        const modelID = defaults[p.id] && p.models[defaults[p.id]] ? defaults[p.id] : Object.keys(p.models)[0];
        if (modelID) set({ model: { providerID: p.id, modelID } });
      }
    }
  } catch {}
}

async function loadPending(directory: string) {
  if (!api) return;
  try {
    const [perms, qs] = await Promise.all([api.permissions(directory), api.questions(directory)]);
    set((s) => {
      const permissions = { ...s.permissions };
      for (const p of perms) permissions[p.id] = p;
      const questions = { ...s.questions };
      for (const q of qs) questions[q.id] = q;
      return { permissions, questions };
    });
  } catch {}
}

// ---------- Proyectos y sesiones ----------

export function projectList(s: State): { directory: string; updated: number }[] {
  const map = new Map<string, number>();
  for (const d of s.prefs.projects) map.set(d, 0);
  for (const ses of Object.values(s.sessions)) {
    map.set(ses.directory, Math.max(map.get(ses.directory) ?? 0, ses.time.updated));
  }
  if (s.directory && !map.has(s.directory)) map.set(s.directory, Date.now());
  return [...map.entries()].map(([directory, updated]) => ({ directory, updated })).sort((a, b) => b.updated - a.updated);
}

export function selectProject(directory: string) {
  set({ directory, sessionId: undefined });
  updatePrefs({ lastDirectory: directory });
  loadMeta(directory);
  loadPending(directory);
}

export function addProject(directory: string) {
  if (!state.prefs.projects.includes(directory)) updatePrefs({ projects: [...state.prefs.projects, directory] });
  selectProject(directory);
}

export function removeProject(directory: string) {
  updatePrefs({ projects: state.prefs.projects.filter((d) => d !== directory) });
}

export async function createProjectFolder(parent: string, name: string) {
  if (!api) throw new Error("Sin conexión");
  const clean = name.trim();
  if (!/^[\w.\- áéíóúñÁÉÍÓÚÑ]+$/.test(clean) || clean === "." || clean === "..")
    throw new Error("Usa solo letras, números, espacios, guiones o puntos en el nombre.");
  const safe = clean.replace(/'/g, "");
  const dir = await api.makeFolder(parent, safe, state.model);
  addProject(dir);
  return dir;
}

export function newChat() {
  set({ sessionId: undefined });
  updatePrefs({ lastSession: undefined });
}

export function selectSession(id: string) {
  const s = state.sessions[id];
  if (s && s.directory !== state.directory) {
    set({ directory: s.directory });
    updatePrefs({ lastDirectory: s.directory });
    loadMeta(s.directory);
    loadPending(s.directory);
  }
  if (s?.model) set({ model: { providerID: s.model.providerID, modelID: s.model.id, variant: s.model.variant && s.model.variant !== "default" ? s.model.variant : undefined } });
  set({ sessionId: id });
  updatePrefs({ lastSession: id });
  loadMessages(id, !!state.messages[id]);
}

export async function loadMessages(id: string, force = false) {
  if (!api) return;
  const s = state.sessions[id];
  if (!s) return;
  if (state.messages[id] && !force) return;
  set((st) => ({ loadingMessages: { ...st.loadingMessages, [id]: true } }));
  try {
    const msgs = await withRetry(() => api!.messages(s.directory, id), 3);
    set((st) => ({ messages: { ...st.messages, [id]: confirmPending(id, msgs) } }));
    saveCache();
  } catch (e) {
    showToast(errMsg(e));
  } finally {
    set((st) => ({ loadingMessages: { ...st.loadingMessages, [id]: false } }));
  }
}

export async function renameSession(id: string, title: string) {
  const s = state.sessions[id];
  if (!api || !s) return;
  try {
    await api.renameSession(s.directory, id, title);
    set((st) => ({ sessions: { ...st.sessions, [id]: { ...(st.sessions[id] ?? s), title } } }));
  } catch (e) {
    showToast(errMsg(e));
  }
}

export async function deleteSession(id: string) {
  const s = state.sessions[id];
  if (!api || !s) return;
  try {
    await api.deleteSession(s.directory, id);
    set((st) => {
      const sessions = { ...st.sessions };
      delete sessions[id];
      return { sessions, sessionId: st.sessionId === id ? undefined : st.sessionId };
    });
  } catch (e) {
    showToast(errMsg(e));
  }
}

// ---------- Enviar mensajes ----------

export async function send(text: string) {
  if (!api) return;
  const directory = state.directory;
  if (!directory) {
    showToast("Primero elige o crea un proyecto.");
    return;
  }
  let id = state.sessionId;
  let localId: string | undefined;
  try {
    id = await withRetry(() => ensureSession(directory));
    const sid = id;
    // Enviar un mensaje confirma un "revertir" pendiente: los mensajes deshechos se quitan ya.
    dropReverted(sid);
    localId = addPending(sid, text);
    set((st) => ({ status: { ...st.status, [sid]: "busy" }, errors: { ...st.errors, [sid]: undefined } }));
    const changed = await withRetry(() => api!.prompt(sessionOf(sid, directory), { text, model: state.model, agent: state.agent }));
    applyChanged(sid, { ...(changed || {}), revert: null });
  } catch (e) {
    if (id) {
      const sid = id;
      if (localId) removePending(sid, localId);
      set((st) => ({ status: { ...st.status, [sid]: "idle" }, errors: { ...st.errors, [sid]: errMsg(e) } }));
    } else showToast(errMsg(e));
    throw e;
  }
}

// Al volver a la app, la red (NetBird/Tailscale) puede tardar un par de segundos en
// despertar: reintentamos los errores de conexión en vez de fallar al primer intento.
async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e: any) {
      last = e;
      if (e?.status !== 0) throw e; // solo errores de red, no de opencode
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw last;
}

function dropReverted(sid: string) {
  const rev = state.sessions[sid]?.revert?.messageID;
  if (!rev) return;
  set((st) => {
    const msgs = st.messages[sid];
    const i = msgs ? msgs.findIndex((m) => m.info.id === rev) : -1;
    return {
      messages: i >= 0 ? { ...st.messages, [sid]: msgs!.slice(0, i) } : st.messages,
      sessions: st.sessions[sid] ? { ...st.sessions, [sid]: { ...st.sessions[sid], revert: null } } : st.sessions,
    };
  });
}

// Burbuja inmediata de tu mensaje, mientras opencode lo recibe.
const pending: Record<string, { id: string; text: string }[]> = {};
function addPending(sid: string, text: string) {
  const id = "local-" + Date.now();
  (pending[sid] ??= []).push({ id, text });
  set((st) => ({ messages: { ...st.messages, [sid]: [...(st.messages[sid] ?? []), pendingMessage(sid, id, text)] } }));
  return id;
}
function pendingMessage(sid: string, id: string, text: string): Message {
  return {
    info: { id, sessionID: sid, role: "user", time: { created: Date.now() } },
    parts: [{ id: id + ":text", messageID: id, sessionID: sid, type: "text", text }],
  };
}
function removePending(sid: string, id: string) {
  pending[sid] = (pending[sid] ?? []).filter((p) => p.id !== id);
  set((st) => ({ messages: { ...st.messages, [sid]: (st.messages[sid] ?? []).filter((m) => m.info.id !== id) } }));
}
// Cuando opencode confirma un mensaje tuyo, se quita la burbuja provisional equivalente.
function confirmPending(sid: string, list: Message[]): Message[] {
  const pend = pending[sid];
  if (!pend?.length) return list;
  const serverTexts = list.filter((m) => m.info.role === "user" && !m.info.id.startsWith("local-")).map((m) => messageText(m));
  const still = pend.filter((p) => !serverTexts.includes(p.text.trim()));
  pending[sid] = still;
  const kept = list.filter((m) => !m.info.id.startsWith("local-") || still.some((p) => p.id === m.info.id));
  for (const p of still) if (!kept.some((m) => m.info.id === p.id)) kept.push(pendingMessage(sid, p.id, p.text));
  return kept;
}

async function ensureSession(directory: string) {
  if (state.sessionId) return state.sessionId;
  const s = await api!.createSession(directory, { agent: state.agent, model: state.model });
  set((st) => ({
    sessions: { ...st.sessions, [s.id]: s },
    messages: { ...st.messages, [s.id]: [] },
    sessionId: s.id,
  }));
  updatePrefs({ lastSession: s.id });
  return s.id;
}

function sessionOf(sid: string, directory: string): Session {
  return state.sessions[sid] ?? { id: sid, title: "", directory, time: { created: Date.now(), updated: Date.now() } };
}

function applyChanged(sid: string, changed: Partial<Session> | void) {
  if (changed && Object.keys(changed).length)
    set((st) => (st.sessions[sid] ? { sessions: { ...st.sessions, [sid]: { ...st.sessions[sid], ...changed } } } : {}));
}

// Ejecuta un comando de opencode (los que aparecen con "/", como /init o /review).
export async function runCommand(name: string, args: string) {
  if (!api) return;
  const directory = state.directory;
  if (!directory) return showToast("Primero elige o crea un proyecto.");
  let sid: string | undefined;
  try {
    sid = await ensureSession(directory);
    const id = sid;
    set((st) => ({ status: { ...st.status, [id]: "busy" }, errors: { ...st.errors, [id]: undefined } }));
    const changed = await api.runCommand(sessionOf(id, directory), name, args, { model: state.model, agent: state.agent });
    applyChanged(id, changed);
  } catch (e) {
    if (sid) {
      const id = sid;
      set((st) => ({ status: { ...st.status, [id]: "idle" }, errors: { ...st.errors, [id]: errMsg(e) } }));
    } else showToast(errMsg(e));
  }
}

// Resume la conversación para liberar espacio de contexto.
export async function compactSession() {
  const sid = state.sessionId;
  const s = sid ? state.sessions[sid] : undefined;
  if (!api || !sid || !s) return showToast("Abre una conversación para compactarla.");
  set((st) => ({ status: { ...st.status, [sid]: "busy" }, errors: { ...st.errors, [sid]: undefined } }));
  showToast("Compactando la conversación…");
  try {
    await api.compact(s, state.model);
    if (api.version === 1) {
      set((st) => ({ status: { ...st.status, [sid]: "idle" } }));
      loadMessages(sid, true);
    }
  } catch (e) {
    set((st) => ({ status: { ...st.status, [sid]: "idle" }, errors: { ...st.errors, [sid]: errMsg(e) } }));
  }
}

// Citas que van a la caja de texto (desde el menú de selección o el botón Citar).
const quoteListeners = new Set<(text: string) => void>();
export function onQuote(cb: (text: string) => void) {
  quoteListeners.add(cb);
  return () => {
    quoteListeners.delete(cb);
  };
}
export function requestQuote(text: string) {
  if (!text.trim()) return;
  quoteListeners.forEach((cb) => cb(text));
}

export function messageText(m?: Message) {
  return (m?.parts ?? [])
    .filter((p) => p.type === "text" && !p.synthetic)
    .map((p) => p.text ?? "")
    .join("\n")
    .trim();
}

function patchSession(id: string, patch: Partial<Session>) {
  set((st) => (st.sessions[id] ? { sessions: { ...st.sessions, [id]: { ...st.sessions[id], ...patch } } } : {}));
}

// Deshace un mensaje tuyo y todo lo que vino después (también los cambios en archivos).
// Hasta que envíes otro mensaje, se puede restaurar.
export async function revertTo(messageID: string) {
  const sid = state.sessionId;
  const s = sid ? state.sessions[sid] : undefined;
  if (!api || !sid || !s) return false;
  if (state.status[sid] === "busy") {
    showToast("Espera a que opencode termine, o detenlo con ■.");
    return false;
  }
  try {
    await api.revert(s, messageID);
    patchSession(sid, { revert: { messageID } });
    return true;
  } catch (e) {
    showToast(errMsg(e));
    return false;
  }
}

export async function undoRevert() {
  const sid = state.sessionId;
  const s = sid ? state.sessions[sid] : undefined;
  if (!api || !sid || !s) return;
  try {
    await api.unrevert(s);
    patchSession(sid, { revert: null });
  } catch (e) {
    showToast(errMsg(e));
  }
}

// Crea una conversación nueva con todo lo anterior a ese mensaje.
export async function forkFrom(messageID: string) {
  const sid = state.sessionId;
  const s = sid ? state.sessions[sid] : undefined;
  if (!api || !sid || !s) return false;
  try {
    const f = await api.fork(s, messageID);
    if (!f?.id) throw new Error("opencode no devolvió la conversación nueva.");
    const fs: Session = { ...f, directory: f.directory || s.directory, parentID: undefined };
    set((st) => ({ sessions: { ...st.sessions, [fs.id]: fs } }));
    selectSession(fs.id);
    showToast("Conversación bifurcada");
    return true;
  } catch (e) {
    showToast(errMsg(e));
    return false;
  }
}

export function resolvePath(input: string) {
  let p = input.trim().replace(/^["']|["']$/g, "");
  const base = (state.directory ?? state.home ?? "/").replace(/\/+$/, "") || "/";
  if (p === "~" || p.startsWith("~/")) p = (state.home ?? "/").replace(/\/+$/, "") + p.slice(1);
  else if (!p.startsWith("/")) p = base + "/" + p;
  const out: string[] = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return "/" + out.join("/");
}

// Cambia la carpeta de trabajo. Si hay una conversación abierta, se mueve con ella.
export async function changeDirectory(directory: string) {
  if (!api) return;
  const sid = state.sessionId;
  const s = sid ? state.sessions[sid] : undefined;
  if (!s || !sid) {
    addProject(directory);
    showToast(`Carpeta: ${directory}`);
    return;
  }
  try {
    await api.move(s, directory);
    patchSession(sid, { directory });
    if (!state.prefs.projects.includes(directory)) updatePrefs({ projects: [...state.prefs.projects, directory] });
    set({ directory });
    updatePrefs({ lastDirectory: directory });
    loadMeta(directory);
    showToast(`Carpeta cambiada a ${directory}`);
  } catch (e) {
    showToast(errMsg(e));
  }
}

// /reload: recarga la configuración de opencode y actualiza modelos, agentes y comandos.
export async function reloadConfig() {
  if (!api) return;
  const dir = state.directory ?? state.home ?? "/";
  showToast("Recargando configuración…");
  try {
    await api.reloadConfig(dir);
    await loadMeta(dir);
    loadPending(dir);
    showToast("Configuración recargada");
  } catch (e) {
    showToast(errMsg(e));
  }
}

// /restart: reinicia el servicio y espera a que vuelva para reconectar.
export async function restartOpencode() {
  if (!api || state.restarting) return;
  const a = api;
  const dir = state.directory ?? state.home ?? "/";
  set({ restarting: true });
  try {
    const before = await a.restartServer(dir);
    const start = Date.now();
    let wentDown = false;
    while (Date.now() - start < 90000) {
      await new Promise((r) => setTimeout(r, 1000));
      const pid = await a.serverPid().catch(() => null);
      if (pid === null) wentDown = true;
      else if ((before !== undefined && pid !== undefined && pid !== before) || (wentDown && pid !== null)) {
        stream?.restart();
        set({ restarting: false, status: {} });
        await resync();
        showToast("opencode reiniciado");
        return;
      }
    }
    throw new Error("opencode no volvió a responder. Revisa el computador (journal o /tmp/opencode-restart.log).");
  } catch (e) {
    set({ restarting: false });
    showToast(errMsg(e));
  }
}

export function setVariant(variant?: string) {
  if (!state.model) return;
  setModel({ ...state.model, variant });
}

// Cuánto del contexto del modelo ocupa la conversación actual.
export function contextUsage(s: State): { used: number; limit?: number; pct?: number } | null {
  const sid = s.sessionId;
  const msgs = sid ? s.messages[sid] : undefined;
  if (!msgs) return null;
  let tokens: Message["info"]["tokens"] | undefined;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const t = msgs[i].info.role === "assistant" ? msgs[i].info.tokens : undefined;
    if (t && (t.input || t.output)) {
      tokens = t;
      break;
    }
  }
  if (!tokens) return null;
  const used = (tokens.input ?? 0) + (tokens.output ?? 0) + (tokens.reasoning ?? 0) + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0);
  const ses = sid ? s.sessions[sid] : undefined;
  const pid = ses?.model?.providerID ?? s.model?.providerID;
  const mid = ses?.model?.id ?? s.model?.modelID;
  const limit = s.providers.find((p) => p.id === pid)?.models[mid ?? ""]?.limit?.context;
  return { used, limit, pct: limit ? Math.min(100, Math.round((used / limit) * 100)) : undefined };
}

export async function abort() {
  const id = state.sessionId;
  const s = id ? state.sessions[id] : undefined;
  if (!api || !id || !s) return;
  try {
    await api.abort(s.directory, id);
  } catch (e) {
    showToast(errMsg(e));
  }
}

export function setModel(m: ModelRef) {
  const recent = [m, ...state.prefs.recentModels.filter((r) => r.providerID !== m.providerID || r.modelID !== m.modelID)].slice(0, 4);
  set({ model: m });
  updatePrefs({ model: m, recentModels: recent });
}

export function setAgent(agent: string) {
  set({ agent });
  updatePrefs({ agent });
}

export async function replyPermission(p: PermissionRequest, reply: "once" | "always" | "reject") {
  const s = state.sessions[p.sessionID];
  const dir = s?.directory ?? state.directory;
  if (!api || !dir) return;
  set((st) => {
    const permissions = { ...st.permissions };
    delete permissions[p.id];
    return { permissions };
  });
  try {
    await api.replyPermission(dir, p, reply);
  } catch (e) {
    showToast(errMsg(e));
  }
}

export async function replyQuestion(q: QuestionRequest, answers: string[][] | null) {
  const s = state.sessions[q.sessionID];
  const dir = s?.directory ?? state.directory;
  if (!api || !dir) return;
  set((st) => {
    const questions = { ...st.questions };
    delete questions[q.id];
    return { questions };
  });
  try {
    if (answers) await api.replyQuestion(dir, q, answers);
    else await api.rejectQuestion(dir, q);
  } catch (e) {
    showToast(errMsg(e));
  }
}

// ---------- Eventos en vivo ----------

function upsertMessage(sid: string, fn: (msgs: Message[]) => Message[]) {
  const cur = state.messages[sid];
  if (!cur) return; // solo seguimos sesiones que ya abrimos
  set((st) => ({ messages: { ...st.messages, [sid]: fn(st.messages[sid] ?? []) } }));
}

function withPart(msgs: Message[], messageID: string, sessionID: string, partID: string, fn: (p: Part | undefined) => Part | null): Message[] {
  let idx = msgs.findIndex((m) => m.info.id === messageID);
  let list = msgs;
  if (idx < 0) {
    list = [...msgs, { info: { id: messageID, sessionID, role: "assistant", time: { created: Date.now() } }, parts: [] }];
    idx = list.length - 1;
  } else list = [...msgs];
  const m = list[idx];
  const pi = m.parts.findIndex((p) => p.id === partID);
  const next = fn(pi >= 0 ? m.parts[pi] : undefined);
  const parts = [...m.parts];
  if (next === null) {
    if (pi >= 0) parts.splice(pi, 1);
  } else if (pi >= 0) parts[pi] = next;
  else parts.push(next);
  list[idx] = { ...m, parts };
  return list;
}

function handleEvent(e: AppEvent) {
  const { type, properties: p } = e ?? ({} as any);
  if (!type || !p) return;
  switch (type) {
    case "session.created":
    case "session.updated": {
      const info: Session = p.info;
      if (!info?.id || info.parentID) return;
      const known = state.sessions[info.id];
      // Si llega un cambio parcial de una sesión que no conocemos, recargamos la lista.
      if (!known && !(info.directory && info.time)) {
        refreshSessions();
        return;
      }
      set((st) => {
        const sessions = { ...st.sessions };
        if (info.time?.archived) delete sessions[info.id];
        else sessions[info.id] = { ...sessions[info.id], ...info, time: { ...sessions[info.id]?.time, ...info.time, updated: info.time?.updated ?? Date.now() } };
        return { sessions };
      });
      return;
    }
    case "session.deleted": {
      const id = p.info?.id ?? p.sessionID;
      set((st) => {
        const sessions = { ...st.sessions };
        delete sessions[id];
        return { sessions, sessionId: st.sessionId === id ? undefined : st.sessionId };
      });
      return;
    }
    case "session.status":
      set((st) => ({ status: { ...st.status, [p.sessionID]: p.status?.type ?? "idle" } }));
      return;
    case "session.idle":
      set((st) => ({ status: { ...st.status, [p.sessionID]: "idle" } }));
      return;
    case "session.error": {
      const sid = p.sessionID;
      const name = p.error?.name;
      if (!sid || name === "MessageAbortedError") return;
      const msg = p.error?.data?.message ?? name ?? "Ocurrió un error";
      set((st) => ({ errors: { ...st.errors, [sid]: msg } }));
      return;
    }
    case "message.updated": {
      const info = p.info;
      upsertMessage(info.sessionID, (msgs) => {
        const i = msgs.findIndex((m) => m.info.id === info.id);
        if (i < 0) return [...msgs, { info, parts: [] }];
        const copy = [...msgs];
        copy[i] = { ...copy[i], info: { ...copy[i].info, ...info } };
        return copy;
      });
      return;
    }
    case "message.removed":
      upsertMessage(p.sessionID, (msgs) => msgs.filter((m) => m.info.id !== p.messageID));
      return;
    case "message.part.updated": {
      const part: Part = p.part;
      if (part?.type === "text" && pending[part.sessionID]?.length && state.messages[part.sessionID]) {
        const msgs = state.messages[part.sessionID];
        const owner = msgs.find((m) => m.info.id === part.messageID);
        if (owner?.info.role === "user" || part.messageID?.startsWith("msg_")) {
          const pend = pending[part.sessionID];
          const hit = pend.find((x) => x.text.trim() === (part.text ?? "").trim());
          if (hit && owner?.info.role === "user") removePending(part.sessionID, hit.id);
        }
      }
      upsertMessage(part.sessionID, (msgs) => withPart(msgs, part.messageID, part.sessionID, part.id, () => part));
      return;
    }
    case "message.part.delta":
      upsertMessage(p.sessionID, (msgs) =>
        withPart(msgs, p.messageID, p.sessionID, p.partID, (old) => {
          const base: Part = old ?? { id: p.partID, messageID: p.messageID, sessionID: p.sessionID, type: "text", text: "" };
          const field = p.field as keyof Part;
          return { ...base, [field]: String((base[field] as string) ?? "") + p.delta };
        }),
      );
      return;
    case "message.part.removed":
      upsertMessage(p.sessionID, (msgs) => withPart(msgs, p.messageID, p.sessionID, p.partID, () => null));
      return;
    case "permission.asked":
      set((st) => ({ permissions: { ...st.permissions, [p.id]: p } }));
      return;
    case "permission.replied":
      set((st) => {
        const permissions = { ...st.permissions };
        delete permissions[p.requestID ?? p.permissionID ?? p.id];
        return { permissions };
      });
      return;
    case "app.refresh-sessions":
      refreshSessions();
      return;
    case "app.reload-messages":
      if (state.messages[p.sessionID]) loadMessages(p.sessionID, true);
      return;
    case "question.asked":
      set((st) => ({ questions: { ...st.questions, [p.id]: p } }));
      return;
    case "question.replied":
    case "question.rejected":
      set((st) => {
        const questions = { ...st.questions };
        delete questions[p.requestID ?? p.id];
        return { questions };
      });
      return;
  }
}
