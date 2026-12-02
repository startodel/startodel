import type { ShallowRef } from "vue";

/**
 * True while an element that started below the fold has not scrolled into view yet, so a
 * component can draw its traces in once. It stays false on the server, without
 * IntersectionObserver and under reduced motion, which leaves the element in its final state.
 */
export function useEnter(target: Readonly<ShallowRef<HTMLElement | null>>) {
  const waiting = ref(false);
  let observer: IntersectionObserver | undefined;
  onMounted(() => {
    const el = target.value;
    if (!el || !("IntersectionObserver" in window)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    waiting.value = true;
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        waiting.value = false;
        observer?.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    observer.observe(el);
  });
  onBeforeUnmount(() => observer?.disconnect());
  return waiting;
}
