import type { InjectionKey } from "vue";
import type { LearningRadio } from "./station";

// The root keeps the transport alive across learning routes, but must not import it.
// Only the lazy player supplies the factory, after the radio popover is opened.
function learningRadioSession() {
  const { user } = useUserSession();
  const mode = String(useRuntimeConfig().public.learningRadio);
  // Keep the existing true/false rollout independent of the scored preview.
  const scored = mode === "scored";
  const flag = mode === "true" || scored;
  const owner = computed(() => (flag ? user.value?.id : undefined));
  const desktop = ref(false);
  const enabled = computed(() => Boolean(owner.value && desktop.value));
  const route = useRoute();
  const radio = shallowRef<LearningRadio>();
  const stop = () => radio.value?.stop();

  if (import.meta.client && flag) {
    watch(
      owner,
      (id) => {
        stop();
        radio.value?.preferences(id);
      },
      { flush: "sync" },
    );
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
    scored,
    radio,
    stop,
    activate(create: (scored: boolean) => LearningRadio) {
      if (!import.meta.client || !enabled.value || route.meta.layout !== "app") return;
      if (!radio.value) {
        radio.value = create(scored);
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
