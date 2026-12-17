(() => {
  const params = new URLSearchParams(location.search);
  const origin = params.get("parent");
  const nonce = params.get("session");
  if (window.parent === window || !origin || !nonce) return;
  let parent;
  try {
    parent = new URL(origin);
  } catch {
    return;
  }
  if (
    parent.origin !== origin ||
    !["127.0.0.1", "localhost"].includes(parent.hostname) ||
    !["http:", "https:"].includes(parent.protocol)
  )
    return;

  const standardVolume = { rain: 1, thunder: 1, campfire: 1, jungle: 1, main_track: 1 };
  localStorage.setItem("AutoDJMode", "MUSIC");
  localStorage.setItem("Volumes", JSON.stringify(standardVolume));
  const contexts = new Set();
  for (const name of ["AudioContext", "webkitAudioContext"]) {
    if (!window[name]) continue;
    window[name] = new Proxy(window[name], {
      construct(target, args, newTarget) {
        const context = Reflect.construct(target, args, newTarget);
        contexts.add(context);
        return context;
      },
    });
  }
  const reply = (type) =>
    window.parent.postMessage({ source: "startodel-lofi", nonce, type }, origin);
  const button = () => document.querySelector("button.play-button:not([disabled])");
  const ready = () => button() && document.querySelector(".progressionList") && contexts.size;
  let playing = false;
  window.addEventListener("lofi-play-state-changed", (event) => {
    playing = event.detail.isPlaying === true;
  });
  const each = (command) =>
    Promise.all(
      [...contexts]
        .filter((context) => context.state !== "closed")
        .map((context) => context[command]()),
    );
  function capPlayback() {
    const clock = [...contexts].find((context) => context.state !== "closed");
    if (!clock) throw new Error("Missing audio clock");
    // A one-frame silent buffer is an audio-clock timer, not part of the arrangement.
    // Suspending playback also suspends this clock, unlike a wall-time timeout.
    const marker = clock.createBufferSource();
    marker.buffer = clock.createBuffer(1, 1, clock.sampleRate);
    marker.loop = true;
    marker.connect(clock.destination);
    marker.onended = () => {
      if (!playing) return;
      button()?.click();
      void each("close").catch(() => undefined);
      reply("ended");
    };
    marker.start();
    marker.stop(clock.currentTime + 120);
  }
  window.addEventListener("message", async (event) => {
    const data = event.data;
    if (event.source !== window.parent || event.origin !== origin || data?.nonce !== nonce) return;
    try {
      if (data.type === "probe") {
        if (ready()) reply("ready");
      } else if (data.type === "start" && ready() && !playing) {
        const unlocked = each("resume");
        // This capture seed matches the approval recording. The unchanged
        // engine still decides the pocket, dropouts, FX and drum timing.
        let seed = 0x5a10de17;
        Math.random = () => {
          seed = (seed + 0x6d2b79f5) | 0;
          let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
          n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
          return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
        };
        button().click();
        await unlocked;
        if (!playing) throw new Error("No upstream play event");
        capPlayback();
        reply("playing");
      } else if (data.type === "resume" && playing) {
        await each("resume");
        reply("playing");
      } else if (data.type === "pause" && playing) {
        await each("suspend");
        reply("paused");
      } else if (
        data.type === "volume" &&
        Number.isInteger(data.value) &&
        data.value >= 0 &&
        data.value <= 100
      ) {
        localStorage.setItem(
          "Volumes",
          JSON.stringify({ ...standardVolume, main_track: data.value / 100 }),
        );
      }
    } catch {
      reply("failed");
    }
  });
  window.addEventListener("pagehide", () => void each("close").catch(() => undefined));
})();
