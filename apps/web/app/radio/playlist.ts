import { computed, shallowRef, ref } from "vue";

export type RadioTrack = {
  id: string;
  title: { en: string; ru: string };
  durationMs: number;
};

export function shuffleCycle<T>(tracks: readonly T[], last?: T, random = Math.random) {
  const queue = [...tracks];
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [queue[i], queue[j]] = [queue[j]!, queue[i]!];
  }
  if (queue.length > 1 && queue[0] === last) {
    const j = 1 + Math.floor(random() * (queue.length - 1));
    [queue[0], queue[j]] = [queue[j]!, queue[0]!];
  }
  return queue;
}

export function createPlaylistRadio(tracks: readonly RadioTrack[]) {
  const phase = ref<"off" | "preparing" | "playing" | "paused" | "error">("off");
  const volume = ref(20);
  const current = shallowRef<RadioTrack>();
  const canSkip = computed(
    () => tracks.length > 1 && (phase.value === "playing" || phase.value === "paused"),
  );
  let key: string | undefined;
  let queue: RadioTrack[] = [];
  let audio: HTMLAudioElement | undefined;
  let generation = 0;
  let ramp = 0;

  function clearAudio() {
    generation++;
    cancelAnimationFrame(ramp);
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }

  function stop() {
    clearAudio();
    phase.value = "off";
    current.value = undefined;
    queue = [];
  }

  function suspend() {
    if (phase.value !== "playing" && phase.value !== "preparing") return;
    generation++;
    audio?.pause();
    phase.value = "paused";
  }

  function play(element: HTMLAudioElement) {
    const run = ++generation;
    phase.value = "preparing";
    // Called in the click stack on the first track, before any await.
    void element.play().then(
      () => {
        if (generation === run) phase.value = "playing";
      },
      (reason: unknown) => {
        if (generation === run)
          phase.value =
            reason instanceof DOMException && reason.name === "NotAllowedError"
              ? "paused"
              : "error";
      },
    );
  }

  function next(autoplay: boolean) {
    if (!queue.length) queue = shuffleCycle(tracks, current.value);
    const track = queue.shift();
    if (!track) return;
    generation++;
    cancelAnimationFrame(ramp);
    const element = (audio ??= createAudio());
    element.pause();
    current.value = track;
    element.volume = volume.value / 100;
    element.preload = autoplay ? "auto" : "none";
    element.src = "/api/radio/tracks/" + encodeURIComponent(track.id);
    if (autoplay) play(element);
    else phase.value = "paused";
  }

  function createAudio() {
    // Keep the first gesture's element across the end-of-track transition
    // and Next: browsers can grant autoplay to an element, not the page.
    const element = new Audio();
    element.addEventListener("ended", () => {
      if (element.ended && phase.value === "playing") next(true);
    });
    element.addEventListener("error", () => {
      if (current.value && element.error) phase.value = "error";
    });
    return element;
  }

  function toggle() {
    if (phase.value === "playing") suspend();
    else if (phase.value === "paused" && audio) play(audio);
  }

  function preferences(id?: string) {
    key = id ? "startodel-study-music:" + id : undefined;
    volume.value = 20;
    try {
      const value: unknown = key ? JSON.parse(localStorage.getItem(key) ?? "{}").volume : null;
      if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100)
        volume.value = value;
    } catch {
      // Playback still works with storage disabled.
    }
  }

  function setVolume(value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 100 || value === volume.value) return;
    volume.value = value;
    if (key) {
      try {
        localStorage.setItem(key, JSON.stringify({ volume: value }));
      } catch {
        // Playback still works with storage disabled.
      }
    }
    cancelAnimationFrame(ramp);
    const element = audio;
    const target = value / 100;
    if (!element) return;
    if (document.hidden || element.paused) {
      element.volume = target;
      return;
    }
    const start = performance.now();
    const from = element.volume;
    const frame = (time: number) => {
      if (element !== audio) return;
      const progress = Math.max(0, Math.min(1, (time - start) / 80));
      element.volume = from + (target - from) * progress;
      if (progress < 1) ramp = requestAnimationFrame(frame);
    };
    ramp = requestAnimationFrame(frame);
  }

  return {
    phase,
    volume,
    current,
    canSkip,
    start: () => next(true),
    skip: () => {
      if (canSkip.value) next(phase.value === "playing");
    },
    toggle,
    suspend,
    stop,
    preferences,
    setVolume,
  };
}

export type PlaylistRadio = ReturnType<typeof createPlaylistRadio>;
