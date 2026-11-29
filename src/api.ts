import { encodeBase64 } from "./base64";
import type {
  Agent,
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

type Query = Record<string, string | number | boolean | undefined>;

export class Api {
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

  async req<T>(method: string, path: string, opts: { query?: Query; body?: unknown; timeout?: number } = {}): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout ?? 20000);
    let res: Response;
    try {
      res = await fetch(this.url(path, opts.query), {
        method,
        headers: {
          Authorization: this.authHeader,
          Accept: "application/json",
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: ctrl.signal,
      });
    } catch (e: any) {
      throw new ApiError(
        e?.name === "AbortError"
          ? "El servidor no respondió a tiempo. ¿Está encendido el computador y conectado a la misma red o Tailscale?"
          : "No se pudo conectar con opencode. Revisa que el computador esté encendido y en la misma red o Tailscale.",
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
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  health() {
    return this.req<{ healthy: boolean; version: string }>("GET", "/global/health", { timeout: 8000 });
  }
  pathInfo() {
    return this.req<{ home: string; directory: string }>("GET", "/path");
  }
  listSessions() {
    return this.req<Session[]>("GET", "/experimental/session", { query: { roots: true, limit: 300 } });
  }
  createSession(directory: string, body: { title?: string; agent?: string } = {}) {
    return this.req<Session>("POST", "/session", { query: { directory }, body });
  }
  renameSession(directory: string, id: string, title: string) {
    return this.req<Session>("PATCH", `/session/${id}`, { query: { directory }, body: { title } });
  }
  deleteSession(directory: string, id: string) {
    return this.req<boolean>("DELETE", `/session/${id}`, { query: { directory } });
  }
  messages(directory: string, id: string) {
    return this.req<Message[]>("GET", `/session/${id}/message`, { query: { directory, limit: 200 }, timeout: 30000 });
  }
  prompt(directory: string, id: string, body: { text: string; model?: ModelRef; agent?: string }) {
    return this.req<void>("POST", `/session/${id}/prompt_async`, {
      query: { directory },
      body: { model: body.model, agent: body.agent, parts: [{ type: "text", text: body.text }] },
    });
  }
  abort(directory: string, id: string) {
    return this.req<boolean>("POST", `/session/${id}/abort`, { query: { directory } });
  }
  shell(directory: string, id: string, command: string, agent = "build", model?: ModelRef) {
    return this.req<Message>("POST", `/session/${id}/shell`, {
      query: { directory },
      body: { agent, model, command },
      timeout: 30000,
    });
  }
  async providers(directory?: string) {
    const r = await this.req<{ all: Provider[]; connected: string[]; default: Record<string, string> }>("GET", "/provider", {
      query: { directory },
      timeout: 30000,
    });
    const connected = new Set(r.connected);
    return { providers: r.all.filter((p) => connected.has(p.id)), defaults: r.default };
  }
  agents(directory?: string) {
    return this.req<Agent[]>("GET", "/agent", { query: { directory } });
  }
  listDir(directory: string) {
    return this.req<FileEntry[]>("GET", "/file", { query: { directory, path: "." } });
  }
  permissions(directory: string) {
    return this.req<PermissionRequest[]>("GET", "/permission", { query: { directory } });
  }
  questions(directory: string) {
    return this.req<QuestionRequest[]>("GET", "/question", { query: { directory } });
  }
  replyPermission(directory: string, requestID: string, reply: "once" | "always" | "reject") {
    return this.req<boolean>("POST", `/permission/${requestID}/reply`, { query: { directory }, body: { reply } });
  }
  replyQuestion(directory: string, requestID: string, answers: string[][]) {
    return this.req<boolean>("POST", `/question/${requestID}/reply`, { query: { directory }, body: { answers } });
  }
  rejectQuestion(directory: string, requestID: string) {
    return this.req<boolean>("POST", `/question/${requestID}/reject`, { query: { directory } });
  }
}
