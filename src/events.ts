import EventSource from "react-native-sse";
import type { AppEvent, OpencodeApi } from "./api";


// Escucha el flujo de eventos global de opencode (todas las carpetas a la vez).
// Se reconecta solo si se corta, y reinicia la conexión periódicamente para no
// acumular memoria (el cliente SSE guarda todo el texto recibido).
export class EventStream {
  private es: EventSource | null = null;
  private received = 0;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private api: OpencodeApi,
    private onEvent: (e: AppEvent) => void,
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
    const es = new EventSource(this.api.url(this.api.eventPath), {
      headers: { Authorization: this.api.authHeader },
      pollingInterval: 0, // la reconexión la manejamos nosotros
      timeout: 0,
    });
    this.es = es;
    es.addEventListener("open", () => {
      this.failures = 0;
      this.onStatus(true);
    });
    es.addEventListener("message", (ev: any) => {
      this.lastMessage = Date.now();
      if (!ev?.data) return;
      this.received += ev.data.length;
      try {
        for (const evt of this.api.translate(JSON.parse(ev.data))) {
          try {
            this.onEvent(evt);
          } catch {}
        }
      } catch {}
      if (this.received > 3_000_000) this.scheduleReconnect(0);
    });
    es.addEventListener("error", () => {
      this.onStatus(false);
      this.scheduleReconnect(this.nextDelay());
    });
    es.addEventListener("close", () => {
      this.onStatus(false);
      this.scheduleReconnect(this.nextDelay());
    });
  }

  private failures = 0;
  // Reintentos rápidos al principio (0,4 s, 0,8 s, 1,6 s…) hasta un máximo de 5 s.
  private nextDelay() {
    const d = Math.min(5000, 400 * 2 ** this.failures);
    this.failures++;
    return d;
  }

  // La conexión en vivo está abierta y recibió algo hace poco.
  healthy() {
    return !!this.es && !this.retryTimer && Date.now() - this.lastMessage < 40000;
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
