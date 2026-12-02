import type { MaybeRefOrGetter } from "vue";

type Target = MaybeRefOrGetter<HTMLElement | null | undefined>;

/**
 * True while the page is scrolled past `start` and has not reached `end`. A long page uses it to
 * keep its action in reach between the two places that show the action in full. It is false on
 * the server and until the first measurement, so nothing depends on it without JavaScript.
 */
export function useScrolledBetween(start: Target, end: Target) {
  const between = ref(false);
  let frame = 0;
  function measure() {
    frame = 0;
    const from = toValue(start);
    const to = toValue(end);
    // The site header covers the top edge, so `start` is gone a little before it leaves the viewport.
    const top = parseFloat(getComputedStyle(document.documentElement).fontSize) * 3.5;
    between.value =
      !!from &&
      from.getBoundingClientRect().bottom < top &&
      (!to || to.getBoundingClientRect().top > window.innerHeight);
  }
  function schedule() {
    frame ||= requestAnimationFrame(measure);
  }
  onMounted(() => {
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
  });
  onBeforeUnmount(() => {
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    cancelAnimationFrame(frame);
  });
  return between;
}
