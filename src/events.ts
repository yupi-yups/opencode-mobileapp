import EventSource from "react-native-sse";
import type { Api } from "./api";

export type GlobalEvent = { directory?: string; payload: { type: string; properties: any } };

// Escucha el flujo de eventos global de opencode (todas las carpetas a la vez).
// Se reconecta solo si se corta, y reinicia la conexión periódicamente para no
// acumular memoria (el cliente SSE guarda todo el texto recibido).
export class EventStream {
  private es: EventSource | null = null;
  private received = 0;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private api: Api,
    private onEvent: (e: GlobalEvent) => void,
    private onStatus: (connected: boolean) => void,
  ) {}

  private lastMessage = 0;
  private watchdog: ReturnType<typeof setInterval> | null = null;

  start() {
    this.stopped = false;
    this.open();
    // opencode manda un "heartbeat" cada pocos segundos; si pasa mucho rato sin
    // nada, asumimos que la conexión murió en silencio y reconectamos.
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (this.es && Date.now() - this.lastMessage > 45000) this.scheduleReconnect(0);
    }, 15000);
  }

  stop() {
    this.stopped = true;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.es?.removeAllEventListeners();
    this.es?.close();
    this.es = null;
  }

  restart() {
    this.stop();
    this.start();
  }

  private open() {
    this.received = 0;
    this.lastMessage = Date.now();
    const es = new EventSource(this.api.url("/global/event"), {
      headers: { Authorization: this.api.authHeader },
      pollingInterval: 0, // la reconexión la manejamos nosotros
      timeout: 0,
    });
    this.es = es;
    es.addEventListener("open", () => this.onStatus(true));
    es.addEventListener("message", (ev: any) => {
      this.lastMessage = Date.now();
      if (!ev?.data) return;
      this.received += ev.data.length;
      try {
        const parsed = JSON.parse(ev.data);
        const evt: GlobalEvent = parsed.payload ? parsed : { payload: parsed };
        this.onEvent(evt);
      } catch {}
      if (this.received > 3_000_000) this.scheduleReconnect(0);
    });
    es.addEventListener("error", () => {
      this.onStatus(false);
      this.scheduleReconnect(3000);
    });
    es.addEventListener("close", () => {
      this.onStatus(false);
      this.scheduleReconnect(3000);
    });
  }

  private scheduleReconnect(delay: number) {
    if (this.stopped) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.es?.removeAllEventListeners();
    this.es?.close();
    this.es = null;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.stopped) this.open();
    }, delay);
  }
}
