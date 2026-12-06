// Cliente para opencode v2 (rutas /api/*). Convierte todo al formato interno
// de la app (el mismo de v1), para que las pantallas no cambien.
import { ApiError, type AppEvent, BaseApi, type OpencodeApi } from "./api";
import { cacheFileFor, File, splitPath } from "./images";
import type { Agent, Command, FileEntry, Message, ModelRef, Part, PermissionRequest, Provider, QuestionRequest, Session } from "./types";

const list = <T,>(r: any): T[] => (Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : []);
const loc = (directory?: string) => (directory ? { "location[directory]": directory } : {});
const ref = (m?: { id?: string; modelID?: string; providerID?: string; variant?: string }): ModelRef | undefined =>
  m?.providerID && (m.modelID || m.id)
    ? { providerID: m.providerID, modelID: (m.modelID || m.id)!, variant: m.variant && m.variant !== "default" ? m.variant : undefined }
    : undefined;
const v2model = (m: ModelRef) => ({ id: m.modelID, providerID: m.providerID, ...(m.variant ? { variant: m.variant } : {}) });
const sameVariant = (a?: string, b?: string) => (a && a !== "default" ? a : undefined) === (b && b !== "default" ? b : undefined);

function toSession(s: any, created?: number): Session {
  const now = Date.now();
  return {
    id: s.id ?? s.sessionID,
    title: s.title ?? "",
    directory: s.location?.directory ?? s.directory ?? "",
    parentID: s.parentID,
    agent: s.agent,
    model: s.model ? { id: s.model.id, providerID: s.model.providerID, variant: s.model.variant } : undefined,
    time: {
      created: s.time?.created ?? created ?? now,
      updated: s.time?.updated ?? created ?? now,
      archived: s.time?.archived,
    },
    revert: s.revert?.messageID ? { messageID: s.revert.messageID } : null,
  };
}

function busy(s: any) {
  const b = s?.time?.busy ?? 0;
  const i = s?.time?.idle ?? 0;
  return b > i;
}

function textOf(content: any): string {
  return list<any>(content)
    .map((c) => (c?.type === "text" ? c.text : c?.type === "file" ? `[archivo] ${c.name ?? c.uri ?? ""}` : ""))
    .filter(Boolean)
    .join("\n");
}

function toolState(st: any) {
  const status = st?.status === "streaming" ? "pending" : st?.status ?? "pending";
  return {
    status,
    input: typeof st?.input === "object" && st.input ? st.input : {},
    output: textOf(st?.content) || undefined,
    error: st?.error?.message,
  } as Part["state"];
}

function toMessage(m: any, sessionID: string): Message | null {
  const base = { id: m.id, sessionID, time: { created: m.time?.created ?? Date.now(), completed: m.time?.completed } };
  if (m.type === "user") {
    return {
      info: { ...base, role: "user" },
      parts: [
        { id: m.id + ":text", messageID: m.id, sessionID, type: "text", text: m.text ?? "" },
        ...list<any>(m.files).map((f, i) => ({ id: `${m.id}:file:${i}`, messageID: m.id, sessionID, type: "file", filename: f.name ?? "archivo" })),
      ],
    };
  }
  if (m.type === "assistant") {
    const count: Record<string, number> = {};
    const parts: Part[] = [];
    for (const c of list<any>(m.content)) {
      if (c.type === "text" || c.type === "reasoning") {
        const n = count[c.type] ?? 0;
        count[c.type] = n + 1;
        parts.push({ id: `${m.id}:${c.type}:${n}`, messageID: m.id, sessionID, type: c.type, text: c.text ?? "" });
      } else if (c.type === "tool") {
        parts.push({ id: `${m.id}:tool:${c.id}`, messageID: m.id, sessionID, type: "tool", tool: c.name, state: toolState(c.state) });
      }
    }
    const err = m.error ?? (m.finish === "error" ? { message: "La respuesta terminó con un error." } : undefined);
    return {
      info: {
        ...base,
        role: "assistant",
        agent: m.agent,
        model: ref(m.model),
        modelID: m.model?.id,
        providerID: m.model?.providerID,
        tokens: m.tokens,
        error: err ? { name: err.type ?? "Error", data: { message: err.message } } : undefined,
      },
      parts,
    };
  }
  if (m.type === "location-switched" && m.location?.directory) {
    return {
      info: { ...base, role: "assistant" },
      parts: [{ id: m.id + ":location", messageID: m.id, sessionID, type: "location", text: m.location.directory }],
    };
  }
  if (m.type === "compaction" && m.status !== "failed") {
    return {
      info: { ...base, role: "assistant", tokens: m.tokens, summary: true },
      parts: [{ id: m.id + ":compaction", messageID: m.id, sessionID, type: "compaction", text: m.status === "running" ? "running" : "" }],
    };
  }
  if (m.type === "shell") {
    return {
      info: { ...base, role: "assistant" },
      parts: [
        {
          id: m.id + ":shell",
          messageID: m.id,
          sessionID,
          type: "tool",
          tool: "bash",
          state: {
            status: m.status === "running" ? "running" : m.exit && m.exit !== 0 ? "error" : "completed",
            input: { command: m.command },
            output: m.output?.output,
          },
        },
      ],
    };
  }
  if (m.type === "compaction" && m.status === "failed") {
    return { info: { ...base, role: "assistant", error: { name: "Error", data: { message: m.error?.message } } }, parts: [] };
  }
  // idle, synthetic, system, cambios de modelo/agente/carpeta, skills: no se muestran.
  return null;
}

function toPermission(p: any): PermissionRequest {
  return {
    id: p.id,
    sessionID: p.sessionID,
    permission: p.action ?? "acción",
    patterns: list<string>(p.resources),
    metadata: { ...(p.metadata ?? {}), ...(p.message ? { message: p.message } : {}) },
    always: list<string>(p.save),
  };
}

function toQuestion(f: any): QuestionRequest {
  const fields = list<any>(f.fields).filter((x) => !x.hidden && x.type !== "external");
  return {
    id: f.id,
    sessionID: f.sessionID,
    questions: fields.map((x) => ({
      question: x.title ?? f.title ?? x.key,
      header: f.title ?? "",
      options:
        x.type === "boolean"
          ? [{ label: "Sí" }, { label: "No" }]
          : list<any>(x.options).map((o) => ({ label: o.label ?? o.value })),
      multiple: x.type === "multiselect",
      custom: x.type === "boolean" ? false : x.custom !== false || !x.options,
    })),
    fields: fields.map((x) => ({ key: x.key, type: x.type, options: x.options })),
  };
}

// Busca el programa del servidor de opencode subiendo por los procesos (el comando corre
// dentro de un ayudante "opencode-pty"), y lanza "service restart" en un proceso aparte.
const RESTART_SCRIPT = String.raw`OC=""; p=$PPID
while [ -z "$OC" ] && [ -n "$p" ] && [ "$p" -gt 1 ]; do
  if tr "\0" " " < /proc/$p/cmdline 2>/dev/null | grep -q " serve"; then
    exe=$(readlink -f /proc/$p/exe)
    case "$(basename "$exe")" in
      node|nodejs|bun) OC=$(tr "\0" "\n" < /proc/$p/cmdline | sed -n 2p) ;;
      *) OC="$exe" ;;
    esac
  fi
  p=$(awk '{print $4}' /proc/$p/stat 2>/dev/null)
done
[ -n "$OC" ] || OC=$(command -v opencode)
echo "usando: $OC" > /tmp/opencode-restart.log
setsid nohup sh -c "sleep 1; '$OC' service restart" >> /tmp/opencode-restart.log 2>&1 < /dev/null &`;

export class ApiV2 extends BaseApi implements OpencodeApi {
  readonly version = 2 as const;
  readonly eventPath = "/api/event";
  private toolNames = new Map<string, string>();

  health() {
    return this.req<any>("GET", "/api/info", { timeout: 10000 }).then((r) => ({ healthy: !!r?.version, version: String(r?.version ?? "") }));
  }
  async pathInfo() {
    const r = await this.req<any>("GET", "/api/location");
    return { home: r?.directory ?? "/", directory: r?.directory ?? "/" };
  }
  async listSessions() {
    const out: Session[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
      const r = await this.req<any>("GET", "/api/session", { query: { limit: 100, order: "desc", parentID: "null", cursor }, timeout: 30000 });
      for (const s of list<any>(r)) if (!s.time?.archived) out.push(toSession(s));
      cursor = r?.cursor?.next ?? undefined;
      if (!cursor || list(r).length < 100) break;
    }
    return out;
  }
  async busySessions() {
    const r = await this.req<any>("GET", "/api/session", { query: { limit: 50, order: "desc", parentID: "null" } });
    return list<any>(r).filter(busy).map((s) => s.id as string);
  }
  async createSession(directory: string, body: { title?: string; agent?: string; model?: ModelRef }) {
    const r = await this.req<any>("POST", "/api/session", {
      body: {
        title: body.title,
        agent: body.agent,
        model: body.model ? v2model(body.model) : undefined,
        location: { directory },
      },
    });
    return toSession(r?.data ?? r);
  }
  renameSession(_directory: string, id: string, title: string) {
    return this.req("PATCH", `/api/session/${id}`, { body: { title } });
  }
  deleteSession(_directory: string, id: string) {
    return this.req("DELETE", `/api/session/${id}`);
  }
  async messages(_directory: string, id: string) {
    const r = await this.req<any>("GET", `/api/session/${id}/message`, { query: { limit: 100, order: "desc" }, timeout: 40000 });
    return list<any>(r)
      .reverse()
      .map((m) => toMessage(m, id))
      .filter((m): m is Message => !!m);
  }
  // Aplica a la sesión el modelo, nivel de razonamiento y modo elegidos en la app.
  private async ensure(session: Session, opts: { model?: ModelRef; agent?: string }) {
    const changed: Partial<Session> = {};
    const m = opts.model;
    if (m && (session.model?.providerID !== m.providerID || session.model?.id !== m.modelID || !sameVariant(session.model?.variant, m.variant))) {
      await this.req("POST", `/api/session/${session.id}/model`, { body: { model: v2model(m) } });
      changed.model = { id: m.modelID, providerID: m.providerID, variant: m.variant };
    }
    if (opts.agent && session.agent !== opts.agent) {
      await this.req("POST", `/api/session/${session.id}/agent`, { body: { agent: opts.agent } });
      changed.agent = opts.agent;
    }
    return changed;
  }
  async prompt(session: Session, body: { text: string; model?: ModelRef; agent?: string }) {
    const changed = await this.ensure(session, body);
    await this.req("POST", `/api/session/${session.id}/prompt`, { body: { text: body.text } });
    return changed;
  }
  async commands(directory: string) {
    return list<any>(await this.req("GET", "/api/command", { query: loc(directory) })).map((c) => ({ name: c.name, description: c.description }) as Command);
  }
  async runCommand(session: Session, name: string, args: string, opts: { model?: ModelRef; agent?: string }) {
    const changed = await this.ensure(session, opts);
    await this.req("POST", `/api/session/${session.id}/command`, { body: { name, text: args } });
    return changed;
  }
  compact(session: Session) {
    return this.req("POST", `/api/session/${session.id}/compact`, { body: {} });
  }
  revert(session: Session, messageID: string) {
    return this.req("POST", `/api/session/${session.id}/revert/stage`, { body: { messageID } });
  }
  unrevert(session: Session) {
    return this.req("DELETE", `/api/session/${session.id}/revert`);
  }
  async fork(session: Session, messageID: string) {
    const r = await this.req<any>("POST", `/api/session/${session.id}/fork`, { body: { before: messageID } });
    return toSession(r?.data ?? r);
  }
  async fetchImage(path: string, key: string, baseDir?: string) {
    const f = cacheFileFor(path, key);
    if (f.exists) return f.uri;
    // opencode solo entrega archivos dentro de la carpeta indicada: si la imagen está en la
    // carpeta de la conversación usamos esa; si no, la carpeta de la propia imagen.
    const base = baseDir?.replace(/\/+$/, "");
    const inside = !!base && path.startsWith(base + "/");
    const { dir, name } = inside ? { dir: base!, name: path.slice(base!.length + 1) } : splitPath(path);
    const url = this.url(`/api/fs/read/${name.split("/").map(encodeURIComponent).join("/")}`, loc(dir));
    try {
      const got = await File.downloadFileAsync(url, f, { headers: { Authorization: this.authHeader }, idempotent: true });
      return got.uri;
    } catch (e: any) {
      try {
        if (f.exists) f.delete();
      } catch {}
      throw new ApiError(/404/.test(String(e?.message)) ? "La imagen no existe en el computador." : "No se pudo descargar la imagen.", 404);
    }
  }
  reloadConfig(directory: string) {
    return this.req("POST", "/api/location/reload", { query: loc(directory), timeout: 60000 });
  }
  async serverPid() {
    const r = await this.req<any>("GET", "/api/info", { timeout: 4000 });
    return typeof r?.pid === "number" ? r.pid : undefined;
  }
  // Igual que /restart en la terminal ("opencode service restart"), pero lanzado desde el
  // propio servidor en un proceso aparte, para que siga vivo mientras el servicio se detiene.
  async restartServer(directory: string) {
    const pid = await this.serverPid().catch(() => undefined);
    const command = RESTART_SCRIPT;
    await this.req("POST", "/api/shell", { query: loc(directory), body: { command, cwd: directory, timeout: 10000 } });
    return pid;
  }
  move(session: Session, directory: string) {
    return this.req("POST", `/api/session/${session.id}/move`, { body: { directory } });
  }
  abort(_directory: string, id: string) {
    return this.req("POST", `/api/session/${id}/interrupt`);
  }
  async makeFolder(parent: string, name: string) {
    const r = await this.req<any>("POST", "/api/shell", {
      query: loc(parent),
      body: { command: `mkdir -p '${name}' && cd '${name}' && (git init -q 2>/dev/null || true)`, cwd: parent, timeout: 20000 },
    });
    const id = r?.data?.id;
    for (let i = 0; id && i < 20; i++) {
      const s = await this.req<any>("GET", `/api/shell/${id}`, { query: loc(parent) }).catch(() => null);
      const st = s?.data?.status;
      if (st && st !== "running") {
        if (st !== "exited" || (s.data.exit ?? 0) !== 0) throw new Error("No se pudo crear la carpeta en el computador.");
        break;
      }
      await new Promise((res) => setTimeout(res, 500));
    }
    return parent.replace(/\/+$/, "") + "/" + name;
  }
  async providers(directory?: string) {
    const [models, provs, def] = await Promise.all([
      this.req<any>("GET", "/api/model", { query: loc(directory), timeout: 30000 }),
      this.req<any>("GET", "/api/provider", { query: loc(directory) }).catch(() => null),
      this.req<any>("GET", "/api/model/default", { query: loc(directory) }).catch(() => null),
    ]);
    const names = new Map<string, string>(list<any>(provs).map((p) => [p.id, p.name ?? p.id]));
    const map = new Map<string, Provider>();
    for (const m of list<any>(models)) {
      if (m.enabled === false || (m.type && m.type !== "chat") || m.status === "deprecated") continue;
      const pid = m.providerID;
      const modelID = m.modelID ?? m.id;
      if (!pid || !modelID) continue;
      if (!map.has(pid)) map.set(pid, { id: pid, name: names.get(pid) ?? pid, models: {} });
      map.get(pid)!.models[modelID] = {
        id: modelID,
        name: m.name ?? modelID,
        providerID: pid,
        variants: list<any>(m.variants).map((v) => v.id).filter((v: string) => v && v !== "default"),
        limit: m.limit,
      };
    }
    const d = def?.data;
    const defaults: Record<string, string> = d?.providerID ? { [d.providerID]: d.modelID ?? d.id } : {};
    const providers = [...map.values()];
    // El proveedor del modelo por defecto va primero.
    if (d?.providerID) providers.sort((a, b) => (a.id === d.providerID ? -1 : b.id === d.providerID ? 1 : 0));
    return { providers, defaults };
  }
  async agents(directory?: string) {
    const r = await this.req<any>("GET", "/api/agent", { query: loc(directory) });
    return list<any>(r).map((a) => ({ name: a.id ?? a.name, mode: a.mode, hidden: a.hidden, description: a.description }) as Agent);
  }
  async listDir(directory: string) {
    const r = await this.req<any>("GET", "/api/fs/list", { query: { ...loc(directory), path: "." } });
    const base = directory.replace(/\/+$/, "");
    return list<any>(r).map((e) => {
      const name = String(e.path).replace(/\/+$/, "").split("/").pop() || String(e.path);
      return { name, path: name, absolute: `${base}/${name}`, type: e.type } as FileEntry;
    });
  }
  async permissions(directory: string) {
    return list<any>(await this.req("GET", "/api/permission/request", { query: loc(directory) })).map(toPermission);
  }
  async questions(directory: string) {
    return list<any>(await this.req("GET", "/api/form", { query: loc(directory) })).map(toQuestion);
  }
  replyPermission(_directory: string, p: PermissionRequest, reply: "once" | "always" | "reject") {
    return this.req("POST", `/api/session/${p.sessionID}/permission/${p.id}/reply`, { body: { decision: reply } });
  }
  replyQuestion(_directory: string, q: QuestionRequest, answers: string[][]) {
    const answer: Record<string, unknown> = {};
    (q.fields ?? []).forEach((f, i) => {
      const labels = answers[i] ?? [];
      const toValue = (l: string) => f.options?.find((o) => o.label === l || o.value === l)?.value ?? l;
      if (f.type === "multiselect") answer[f.key] = labels.map(toValue);
      else if (f.type === "boolean") answer[f.key] = labels[0] === "Sí";
      else if (f.type === "number" || f.type === "integer") answer[f.key] = Number(labels[0]);
      else answer[f.key] = toValue(labels[0] ?? "");
    });
    return this.req("POST", `/api/session/${q.sessionID}/form/${q.id}/reply`, { body: { answer } });
  }
  rejectQuestion(_directory: string, q: QuestionRequest) {
    return this.req("DELETE", `/api/session/${q.sessionID}/form/${q.id}`);
  }

  // Traduce los eventos de v2 a los que entiende la app.
  translate(raw: any): AppEvent[] {
    const t: string = raw?.type;
    const d = raw?.data ?? {};
    const sid: string = d.sessionID;
    const aid: string = d.assistantMessageID;
    const at: number = raw?.created ?? Date.now();
    const ev = (type: string, properties: any): AppEvent => ({ type, properties });
    const part = (p: Partial<Part>) => ev("message.part.updated", { part: { messageID: aid, sessionID: sid, ...p } });
    switch (t) {
      case "session.created":
        return d.parentID ? [] : [ev("session.created", { info: toSession({ ...d, id: sid }, at) })];
      case "session.renamed":
        return [ev("session.updated", { info: { id: sid, title: d.title } })];
      case "session.agent.selected":
        return [ev("session.updated", { info: { id: sid, agent: d.agent } })];
      case "session.model.selected":
        return d.model ? [ev("session.updated", { info: { id: sid, model: { id: d.model.id, providerID: d.model.providerID } } })] : [];
      case "session.deleted":
      case "session.archived":
        return [ev("session.deleted", { info: { id: sid } })];
      case "session.unarchived":
      case "session.forked":
        return [ev("app.refresh-sessions", {})];
      case "session.moved":
        return d.location?.directory
          ? [ev("session.updated", { info: { id: sid, directory: d.location.directory } }), ev("app.reload-messages", { sessionID: sid })]
          : [ev("app.refresh-sessions", {})];
      case "session.revert.staged":
        return [ev("session.updated", { info: { id: sid, revert: d.revert?.messageID ? { messageID: d.revert.messageID } : null } })];
      case "session.revert.cleared":
        return [ev("session.updated", { info: { id: sid, revert: null } })];
      case "session.revert.committed":
        return [ev("session.updated", { info: { id: sid, revert: null } }), ev("app.reload-messages", { sessionID: sid })];
      case "session.execution.started":
        return [ev("session.status", { sessionID: sid, status: { type: "busy" } })];
      case "session.execution.succeeded":
      case "session.execution.interrupted":
        return [ev("session.status", { sessionID: sid, status: { type: "idle" } }), ev("app.reload-messages", { sessionID: sid })];
      case "session.execution.failed":
        return [
          ev("session.error", { sessionID: sid, error: { name: d.error?.type ?? "Error", data: { message: d.error?.message } } }),
          ev("session.status", { sessionID: sid, status: { type: "idle" } }),
          ev("app.reload-messages", { sessionID: sid }),
        ];
      case "session.status":
        return [ev("session.status", { sessionID: sid, status: { type: d.status?.type === "busy" || d.status?.type === "retry" ? "busy" : "idle" } })];
      case "session.inbox.enqueued":
        if (d.item?.type !== "user") return [];
        return [
          ev("message.updated", { info: { id: d.inboxID, sessionID: sid, role: "user", time: { created: at } } }),
          ev("message.part.updated", {
            part: { id: d.inboxID + ":text", messageID: d.inboxID, sessionID: sid, type: "text", text: d.item?.payload?.text ?? "" },
          }),
        ];
      case "session.step.started":
        return [ev("message.updated", { info: { id: aid, sessionID: sid, role: "assistant", time: { created: at } } })];
      case "session.step.ended":
        return d.tokens ? [ev("message.updated", { info: { id: aid, sessionID: sid, role: "assistant", tokens: d.tokens } })] : [];
      case "session.compaction.started":
        return [ev("session.status", { sessionID: sid, status: { type: "busy" } })];
      case "session.compaction.ended":
        return [ev("session.status", { sessionID: sid, status: { type: "idle" } }), ev("app.reload-messages", { sessionID: sid })];
      case "session.compaction.failed":
        return [
          ev("session.error", { sessionID: sid, error: { name: "Error", data: { message: "No se pudo compactar: " + (d.error?.message ?? "") } } }),
          ev("app.reload-messages", { sessionID: sid }),
        ];
      case "session.step.failed":
        return [
          ev("message.updated", {
            info: { id: aid, sessionID: sid, role: "assistant", time: { created: at }, error: { name: "Error", data: { message: d.error?.message } } },
          }),
        ];
      case "session.text.started":
      case "session.reasoning.started": {
        const kind = t.split(".")[1];
        return [part({ id: `${aid}:${kind}:${d.ordinal}`, type: kind, text: "" })];
      }
      case "session.text.delta":
      case "session.reasoning.delta": {
        const kind = t.split(".")[1];
        return [ev("message.part.delta", { sessionID: sid, messageID: aid, partID: `${aid}:${kind}:${d.ordinal}`, field: "text", delta: d.delta ?? "" })];
      }
      case "session.text.ended":
      case "session.reasoning.ended": {
        const kind = t.split(".")[1];
        return [part({ id: `${aid}:${kind}:${d.ordinal}`, type: kind, text: d.text ?? "" })];
      }
      case "session.tool.input.started":
        this.toolNames.set(d.id, d.name);
        return [part({ id: `${aid}:tool:${d.id}`, type: "tool", tool: d.name, state: { status: "pending", input: {} } })];
      case "session.tool.called":
        return [part({ id: `${aid}:tool:${d.id}`, type: "tool", tool: this.toolNames.get(d.id) ?? d.name ?? "tool", state: { status: "running", input: d.input ?? {} } })];
      case "session.tool.success":
      case "session.tool.failed": {
        const name = this.toolNames.get(d.id) ?? "tool";
        this.toolNames.delete(d.id);
        return [
          part({
            id: `${aid}:tool:${d.id}`,
            type: "tool",
            tool: name,
            state: { status: t.endsWith("success") ? "completed" : "error", input: {}, output: textOf(d.content) || undefined, error: d.error?.message },
          }),
        ];
      }
      case "permission.asked":
        return [ev("permission.asked", toPermission(d))];
      case "permission.replied":
        return [ev("permission.replied", { requestID: d.requestID })];
      case "form.created":
        return d.form ? [ev("question.asked", toQuestion(d.form))] : [];
      case "form.replied":
      case "form.cancelled":
        return [ev("question.replied", { requestID: d.id })];
      default:
        return [];
    }
  }
}

// Averigua si el servidor es opencode v2 (tiene /api/info) o v1.
export async function detectVersion(api: BaseApi): Promise<1 | 2> {
  try {
    const r = await api.req<any>("GET", "/api/info", { timeout: 12000 });
    if (r && typeof r === "object" && typeof r.version === "string") return 2;
  } catch (e: any) {
    if (e?.status === 401) throw e;
  }
  return 1;
}
