import { computed, ref } from "vue";
import type { LearningRadio, Phase } from "./station";

const renderer = "http://127.0.0.1:4197";

// The existing signed-in desktop session owns this disposable renderer.
// The reference code executes on a separate loopback origin.
export function createPilotPlayer(stock: LearningRadio): LearningRadio {
  if (
    !import.meta.dev ||
    !["127.0.0.1", "localhost"].includes(location.hostname) ||
    location.origin === renderer
  )
    return stock;
  const mode = ref<"local" | "stock">("local");
  const phase = ref<Phase>("preparing");
  const volume = ref(100);
  const nonce = crypto.randomUUID();
  let probe: ReturnType<typeof setInterval> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let frame: HTMLIFrameElement | undefined;

  function send(type: string, value?: number) {
    frame?.contentWindow?.postMessage({ nonce, type, value }, renderer);
  }

  function cancelTimers() {
    clearInterval(probe);
    clearTimeout(timeout);
    probe = undefined;
  }

  function remove() {
    cancelTimers();
    window.removeEventListener("message", receive);
    frame?.remove();
    frame = undefined;
    phase.value = "off";
  }

  function fallback() {
    remove();
    mode.value = "stock";
  }

  function receive(event: MessageEvent) {
    if (event.origin !== renderer || event.source !== frame?.contentWindow) return;
    const message = event.data;
    if (message?.nonce !== nonce || message.source !== "startodel-lofi") return;
    if (message.type === "ready" && phase.value === "preparing" && probe !== undefined) {
      cancelTimers();
      phase.value = "off";
      send("volume", volume.value);
    } else if (message.type === "playing" && phase.value === "preparing" && probe === undefined) {
      clearTimeout(timeout);
      phase.value = "playing";
    } else if (message.type === "paused" && phase.value === "preparing" && probe === undefined) {
      clearTimeout(timeout);
      phase.value = "paused";
    } else if (message.type === "ended" && probe === undefined) {
      // Reset all upstream transport state. A fresh frame can be prepared
      // now, but starting it still requires another click in the panel.
      remove();
      mount();
    } else if (message.type === "failed") fallback();
  }

  function mount() {
    if (frame) return;
    frame = document.createElement("iframe");
    frame.title = "Local Lo-fi audio renderer";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.allow = "autoplay";
    frame.sandbox.add("allow-scripts", "allow-same-origin");
    frame.style.cssText =
      "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;border:0;pointer-events:none";
    frame.src = renderer + "/?" + new URLSearchParams({ parent: location.origin, session: nonce });
    window.addEventListener("message", receive);
    document.body.append(frame);
    phase.value = "preparing";
    probe = setInterval(() => send("probe"), 100);
    timeout = setTimeout(fallback, 90_000);
  }

  function playback(type: "start" | "resume" | "pause") {
    phase.value = "preparing";
    send(type);
    timeout = setTimeout(fallback, 4500);
  }

  mount();
  return {
    ...stock,
    localPilot: computed(() => mode.value === "local"),
    phase: computed(() => (mode.value === "local" ? phase.value : stock.phase.value)),
    volume: computed(() => (mode.value === "local" ? volume.value : stock.volume.value)),
    genres: computed(() => (mode.value === "local" ? ["lofi" as const] : stock.genres.value)),
    canSkip: computed(() => (mode.value === "local" ? false : stock.canSkip.value)),
    canRetry: computed(() => (mode.value === "local" ? false : stock.canRetry.value)),
    skip() {
      if (mode.value === "stock") stock.skip();
    },
    retryPreload() {
      if (mode.value === "stock") stock.retryPreload();
    },
    async start() {
      if (mode.value === "stock") return stock.start();
      if (!frame) return mount();
      if (phase.value === "off") playback("start");
    },
    toggle() {
      if (mode.value === "stock") stock.toggle();
      else if (phase.value === "playing") playback("pause");
      else if (phase.value === "paused") playback("resume");
    },
    suspend() {
      if (mode.value === "stock") stock.suspend();
      else if (phase.value === "playing") playback("pause");
      else if (phase.value === "preparing") remove();
    },
    stop(nextPhase) {
      remove();
      stock.stop(nextPhase);
    },
    preferences(id) {
      volume.value = 100;
      stock.preferences(id);
    },
    setVolume(value) {
      if (mode.value === "stock") return stock.setVolume(value);
      if (Number.isInteger(value) && value >= 0 && value <= 100) {
        volume.value = value;
        send("volume", value);
      }
    },
    setGenre(...args) {
      if (mode.value === "stock") stock.setGenre(...args);
    },
  };
}
