import { encodeBase64 } from "./base64";
import { cacheFileFor, File, splitPath } from "./images";
import type {
  Agent,
  Command,
  Connection,
  FileEntry,
  Message,
  ModelRef,
  PermissionRequest,
  Provider,
  QuestionRequest,
  Session,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type Query = Record<string, string | number | boolean | undefined>;

// Evento ya traducido al formato interno de la app (el de opencode v1).
export type AppEvent = { type: string; properties: any };

// Lo que la app necesita de opencode, sea v1 o v2.
export interface OpencodeApi {
  readonly version: 1 | 2;
  readonly eventPath: string;
  readonly authHeader: string;
  url(path: string, query?: Query): string;
  translate(raw: any): AppEvent[];
  health(): Promise<{ healthy: boolean; version: string }>;
  pathInfo(): Promise<{ home: string; directory: string }>;
  listSessions(): Promise<Session[]>;
  createSession(directory: string, body: { title?: string; agent?: string; model?: ModelRef }): Promise<Session>;
  renameSession(directory: string, id: string, title: string): Promise<unknown>;
  deleteSession(directory: string, id: string): Promise<unknown>;
  messages(directory: string, id: string): Promise<Message[]>;
  prompt(session: Session, body: { text: string; model?: ModelRef; agent?: string }): Promise<Partial<Session> | void>;
  abort(directory: string, id: string): Promise<unknown>;
  makeFolder(parent: string, name: string, model?: ModelRef): Promise<string>;
  providers(directory?: string): Promise<{ providers: Provider[]; defaults: Record<string, string> }>;
  agents(directory?: string): Promise<Agent[]>;
  listDir(directory: string): Promise<FileEntry[]>;
  permissions(directory: string): Promise<PermissionRequest[]>;
  questions(directory: string): Promise<QuestionRequest[]>;
  replyPermission(directory: string, p: PermissionRequest, reply: "once" | "always" | "reject"): Promise<unknown>;
  replyQuestion(directory: string, q: QuestionRequest, answers: string[][]): Promise<unknown>;
  rejectQuestion(directory: string, q: QuestionRequest): Promise<unknown>;
  commands(directory: string): Promise<Command[]>;
  runCommand(session: Session, name: string, args: string, opts: { model?: ModelRef; agent?: string }): Promise<Partial<Session> | void>;
  compact(session: Session, model?: ModelRef): Promise<unknown>;
  revert(session: Session, messageID: string): Promise<unknown>;
  unrevert(session: Session): Promise<unknown>;
  fork(session: Session, messageID: string): Promise<Session>;
  move(session: Session, directory: string): Promise<unknown>;
  // Descarga un archivo de imagen del computador a la caché del teléfono y devuelve su uri local.
  fetchImage(path: string, key: string, baseDir?: string): Promise<string>;
  // /reload: vuelve a leer la configuración (modelos, agentes, MCP, comandos).
  reloadConfig(directory: string): Promise<unknown>;
  // /restart: reinicia el servicio de opencode. Devuelve el identificador del proceso actual.
  restartServer(directory: string): Promise<number | undefined>;
  serverPid(): Promise<number | undefined>;
}

export abstract class BaseApi {
  constructor(public conn: Connection) {}

  get authHeader() {
    return "Basic " + encodeBase64(`${this.conn.username}:${this.conn.password}`);
  }

  url(path: string, query?: Query) {
    const qs = Object.entries(query ?? {})
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join("&");
    return this.conn.url + path + (qs ? "?" + qs : "");
  }

  async req<T>(
    method: string,
    path: string,
    opts: { query?: Query; body?: unknown; timeout?: number; headers?: Record<string, string> } = {},
  ): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 25000);
    let res: Response;
    try {
      res = await fetch(this.url(path, opts.query), {
        method,
        headers: {
          Authorization: this.authHeader,
          Accept: "application/json",
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...opts.headers,
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: ctrl.signal,
      });
    } catch (e: any) {
      throw new ApiError(
        e?.name === "AbortError"
          ? "El servidor no respondió a tiempo. ¿Está encendido el computador y conectado a NetBird o Tailscale?"
          : "No se pudo conectar con opencode. Revisa que el computador esté encendido y que NetBird o Tailscale esté activo en el teléfono.",
        0,
      );
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401) throw new ApiError("La contraseña del servidor no coincide. Vuelve a vincular desde el bot.", 401);
    const text = await res.text();
    if (!res.ok) {
      let msg = `Error ${res.status}`;
      try {
        const j = JSON.parse(text);
        msg = j?.data?.message || j?.message || msg;
      } catch {}
      throw new ApiError(msg, res.status);
    }
    if (!text) return undefined as T;
    if (/^\s*</.test(text)) throw new ApiError(`El servidor respondió una página web en ${path} (ruta no disponible).`, 404);
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }
}

// ---------------- opencode v1 ----------------

const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

export class Api extends BaseApi implements OpencodeApi {
  readonly version = 1 as const;
  readonly eventPath = "/global/event";

  translate(raw: any): AppEvent[] {
    const p = raw?.payload ?? raw;
    return p?.type ? [{ type: p.type, properties: p.properties ?? {} }] : [];
  }

  health() {
    return this.req<{ healthy: boolean; version: string }>("GET", "/global/health", { timeout: 10000 });
  }
  pathInfo() {
    return this.req<{ home: string; directory: string }>("GET", "/path");
  }
  async listSessions() {
    return arr<Session>(await this.req("GET", "/experimental/session", { query: { roots: true, limit: 300 } }));
  }
  createSession(directory: string, body: { title?: string; agent?: string; model?: ModelRef } = {}) {
    return this.req<Session>("POST", "/session", { query: { directory }, body: { title: body.title, agent: body.agent } });
  }
  renameSession(directory: string, id: string, title: string) {
    return this.req<Session>("PATCH", `/session/${id}`, { query: { directory }, body: { title } });
  }
  deleteSession(directory: string, id: string) {
    return this.req<boolean>("DELETE", `/session/${id}`, { query: { directory } });
  }
  async messages(directory: string, id: string) {
    return arr<Message>(await this.req("GET", `/session/${id}/message`, { query: { directory, limit: 200 }, timeout: 40000 }));
  }
  async prompt(session: Session, body: { text: string; model?: ModelRef; agent?: string }) {
    await this.req<void>("POST", `/session/${session.id}/prompt_async`, {
      query: { directory: session.directory },
      body: {
        model: body.model ? { providerID: body.model.providerID, modelID: body.model.modelID } : undefined,
        variant: body.model?.variant,
        agent: body.agent,
        parts: [{ type: "text", text: body.text }],
      },
    });
  }
  async commands(directory: string) {
    return arr<any>(await this.req("GET", "/command", { query: { directory } })).map((c) => ({ name: c.name, description: c.description }));
  }
  async runCommand(session: Session, name: string, args: string, opts: { model?: ModelRef; agent?: string }) {
    // En v1 la llamada espera a que el comando termine; el progreso llega por eventos.
    await this.req("POST", `/session/${session.id}/command`, {
      query: { directory: session.directory },
      body: {
        command: name,
        arguments: args,
        agent: opts.agent,
        model: opts.model ? `${opts.model.providerID}/${opts.model.modelID}` : undefined,
        variant: opts.model?.variant,
      },
      timeout: 30 * 60 * 1000,
    });
  }
  revert(session: Session, messageID: string) {
    return this.req("POST", `/session/${session.id}/revert`, { query: { directory: session.directory }, body: { messageID } });
  }
  unrevert(session: Session) {
    return this.req("POST", `/session/${session.id}/unrevert`, { query: { directory: session.directory } });
  }
  fork(session: Session, messageID: string) {
    return this.req<Session>("POST", `/session/${session.id}/fork`, { query: { directory: session.directory }, body: { messageID } });
  }
  async fetchImage(path: string, key: string) {
    const f = cacheFileFor(path, key);
    if (f.exists) return f.uri;
    const r = await this.req<any>("GET", "/file/content", { query: { path, directory: splitPath(path).dir }, timeout: 60000 });
    if (!r?.content || r.type !== "binary") throw new ApiError("No es una imagen o no existe.", 404);
    await f.write(r.content, { encoding: "base64" });
    return f.uri;
  }
  reloadConfig(directory: string) {
    return this.req("POST", "/instance/dispose", { query: { directory } });
  }
  async restartServer(): Promise<number | undefined> {
    throw new Error("Reiniciar desde la app requiere opencode v2 (opencode service).");
  }
  async serverPid() {
    return undefined;
  }
  async move(_session: Session, _directory: string): Promise<unknown> {
    throw new Error("Cambiar de carpeta sin cambiar de conversación requiere opencode v2.");
  }
  compact(session: Session, model?: ModelRef) {
    return this.req("POST", `/session/${session.id}/summarize`, {
      query: { directory: session.directory },
      body: { providerID: model?.providerID, modelID: model?.modelID },
      timeout: 30 * 60 * 1000,
    });
  }
  abort(directory: string, id: string) {
    return this.req<boolean>("POST", `/session/${id}/abort`, { query: { directory } });
  }
  async makeFolder(parent: string, name: string, model?: ModelRef) {
    // v1 no tiene un comando para crear carpetas: usamos una sesión temporal.
    const tmp = await this.createSession(parent, { title: "Crear proyecto" });
    try {
      await this.req("POST", `/session/${tmp.id}/shell`, {
        query: { directory: parent },
        body: { agent: "build", model, command: `mkdir -p '${name}' && cd '${name}' && (git init -q 2>/dev/null || true) && pwd` },
        timeout: 30000,
      });
    } finally {
      this.deleteSession(parent, tmp.id).catch(() => {});
    }
    return parent.replace(/\/+$/, "") + "/" + name;
  }
  async providers(directory?: string) {
    const r = await this.req<{ all: Provider[]; connected: string[]; default: Record<string, string> }>("GET", "/provider", {
      query: { directory },
      timeout: 30000,
    });
    const connected = new Set(arr<string>(r?.connected));
    const providers = arr<any>(r?.all)
      .filter((p) => connected.has(p.id) && p.models)
      .map((p) => ({
        id: p.id,
        name: p.name ?? p.id,
        models: Object.fromEntries(
          Object.entries(p.models as Record<string, any>).map(([k, m]) => [
            k,
            { id: m.id ?? k, name: m.name ?? k, providerID: p.id, variants: Object.keys(m.variants ?? {}), limit: m.limit },
          ]),
        ),
      })) as Provider[];
    return { providers, defaults: r?.default ?? {} };
  }
  async agents(directory?: string) {
    return arr<Agent>(await this.req("GET", "/agent", { query: { directory } }));
  }
  async listDir(directory: string) {
    return arr<FileEntry>(await this.req("GET", "/file", { query: { directory, path: "." } }));
  }
  async permissions(directory: string) {
    return arr<PermissionRequest>(await this.req("GET", "/permission", { query: { directory } }));
  }
  async questions(directory: string) {
    return arr<QuestionRequest>(await this.req("GET", "/question", { query: { directory } }));
  }
  replyPermission(directory: string, p: PermissionRequest, reply: "once" | "always" | "reject") {
    return this.req<boolean>("POST", `/permission/${p.id}/reply`, { query: { directory }, body: { reply } });
  }
  replyQuestion(directory: string, q: QuestionRequest, answers: string[][]) {
    return this.req<boolean>("POST", `/question/${q.id}/reply`, { query: { directory }, body: { answers } });
  }
  rejectQuestion(directory: string, q: QuestionRequest) {
    return this.req<boolean>("POST", `/question/${q.id}/reject`, { query: { directory } });
  }
}
