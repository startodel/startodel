import type { InjectionKey } from "vue";
import type { PlaylistRadio, RadioTrack } from "./playlist";

// The root keeps the transport alive across learning routes, but must not import it.
// Only the lazy player supplies the factory, after the radio popover is opened.
function learningRadioSession() {
  const { user } = useUserSession();
  const flag = String(useRuntimeConfig().public.learningRadio) === "true";
  const owner = computed(() => (flag ? user.value?.id : undefined));
  const desktop = ref(false);
  const route = useRoute();
  const tracks = shallowRef<RadioTrack[]>([]);
  const eligible = computed(() =>
    Boolean(owner.value && desktop.value && route.meta.layout === "app"),
  );
  const enabled = computed(() => eligible.value && tracks.value.length > 0);
  const radio = shallowRef<PlaylistRadio>();
  const stop = () => radio.value?.stop();

  if (import.meta.client && flag) {
    watch(
      owner,
      () => {
        stop();
        radio.value = undefined;
        tracks.value = [];
      },
      { flush: "sync" },
    );
    watch([owner, eligible], async ([id, ready], _, onCleanup) => {
      if (!id || !ready || tracks.value.length) return;
      const request = new AbortController();
      onCleanup(() => request.abort());
      try {
        const catalog = await $fetch<{ tracks: RadioTrack[] }>("/api/radio", {
          signal: request.signal,
          retry: 0,
        });
        if (!request.signal.aborted) tracks.value = catalog.tracks;
      } catch {
        // Unavailable station: hide the control without interrupting the lesson.
      }
    });
    watch(
      () => route.meta.layout,
      (layout) => {
        if (layout !== "app") stop();
      },
    );
    // Match the rail breakpoint in AppShell. Width alone would also enable
    // landscape phones. Any fine pointer + hover allows a hybrid with a mouse.
    const screen = window.matchMedia(
      "(width > 52rem) and (any-pointer: fine) and (any-hover: hover)",
    );
    const updateScreen = () => {
      desktop.value = screen.matches;
      if (!desktop.value) radio.value?.suspend();
    };
    onMounted(() => {
      updateScreen();
      screen.addEventListener("change", updateScreen);
      window.addEventListener("pagehide", stop);
    });
    onBeforeUnmount(() => {
      screen.removeEventListener("change", updateScreen);
      window.removeEventListener("pagehide", stop);
      stop();
    });
  }

  return {
    enabled,
    radio,
    stop,
    activate(create: (tracks: readonly RadioTrack[]) => PlaylistRadio) {
      if (!import.meta.client || !enabled.value || route.meta.layout !== "app") return;
      if (!radio.value) {
        radio.value = create(tracks.value);
        radio.value.preferences(owner.value);
      }
      return radio.value;
    },
  };
}

const key: InjectionKey<ReturnType<typeof learningRadioSession>> = Symbol("learning-radio-session");

export function provideLearningRadioSession() {
  provide(key, learningRadioSession());
}

export function useLearningRadioSession() {
  return inject(key, undefined);
}
