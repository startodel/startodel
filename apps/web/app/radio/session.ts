import type { InjectionKey } from "vue";
import type { LearningRadio } from "./station";

// The root keeps the transport alive across learning routes, but must not import it.
// Only the lazy player supplies the factory, after the radio popover is opened.
function learningRadioSession() {
  const { user } = useUserSession();
  const flag = String(useRuntimeConfig().public.learningRadio) === "true";
  const owner = computed(() => (flag ? user.value?.id : undefined));
  const enabled = computed(() => Boolean(owner.value));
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
    onMounted(() => window.addEventListener("pagehide", stop));
    onBeforeUnmount(() => {
      window.removeEventListener("pagehide", stop);
      stop();
    });
  }

  return {
    enabled,
    radio,
    stop,
    activate(create: () => LearningRadio) {
      if (!import.meta.client || !owner.value || route.meta.layout !== "app") return;
      if (!radio.value) {
        radio.value = create();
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
