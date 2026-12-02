<script setup lang="ts">
import type { MenuItem } from "./Menu.vue";

/**
 * A secondary action that shares a page. Its menu copies the link, opens Telegram or X with a
 * short text and the link, or copies that text with the link for any other messenger. Where the
 * browser has a share sheet of its own, the menu ends with it. `title` names what is shared and
 * `text` adds one line about it. Keep the link out of both.
 */
const props = withDefaults(
  defineProps<{
    url: string;
    title: string;
    text?: string;
    size?: "sm" | "md" | "lg";
    align?: "start" | "center" | "end";
  }>(),
  { size: "md", align: "start" },
);
const { t } = useI18n();
const { push: notify } = useToast();
const { state, copy } = useCopy();
const open = ref(false);
// Only the browser knows whether it has a share sheet, so the server renders the menu without it.
const sheet = ref(false);
const shared = computed(() => ({
  title: props.title,
  text: shareText(props.title, props.text),
  url: props.url,
}));
onMounted(() => {
  sheet.value =
    typeof navigator.share === "function" && (navigator.canShare?.(shared.value) ?? true);
});
const items = computed(() => {
  const list: MenuItem[] = [
    { id: "link", label: t("share.copyLink"), icon: "link" },
    {
      id: "telegram",
      label: t("share.telegram"),
      icon: "telegram",
      href: telegramShareUrl(props.url, shared.value.text),
    },
    {
      id: "x",
      label: t("share.x"),
      icon: "x-logo",
      href: xShareUrl(props.url, postText(props.title, props.text)),
    },
    { id: "text", label: t("share.copyText"), icon: "copy" },
  ];
  if (sheet.value)
    list.push({ id: "sheet", label: t("share.more"), icon: "more", separated: true });
  return list;
});
async function put(text: string, done: string) {
  if (await copy(text)) notify({ tone: "success", title: done, timeout: 3000 });
  // The message stays until it is dismissed, so the text can be selected and copied by hand.
  else notify({ tone: "danger", title: t("share.copyFailed"), text, timeout: 0 });
}
async function openSheet() {
  // The selection closes the menu on the next tick.
  const closed = nextTick();
  try {
    await navigator.share(shared.value);
  } catch (error) {
    // The learner closed the sheet.
    if (error instanceof DOMException && error.name === "AbortError") return;
    // The sheet did not open, so the menu comes back without it. It waits for the selection to
    // close the menu and for focus to return to the button, and only then takes focus again.
    sheet.value = false;
    await closed;
    await new Promise((done) => setTimeout(done));
    open.value = true;
  }
}
function select(id: string) {
  if (id === "link") void put(props.url, t("share.linkCopied"));
  else if (id === "text")
    void put(shareMessage(props.title, props.text, props.url), t("share.textCopied"));
  // The sheet opens only from the selection itself, so it is called before anything is awaited.
  else if (id === "sheet") void openSheet();
}
</script>
<template>
  <UiMenu v-model:open="open" :items="items" :align="align" @select="select">
    <UiButton :size="size" :icon="state === 'copied' ? 'check' : 'share'">{{
      $t("share.label")
    }}</UiButton>
  </UiMenu>
</template>
