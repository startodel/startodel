<script setup lang="ts">
import { languageCookie } from "../../../shared/locale";
/**
 * Switches the interface language. Each option links to the current page in that language, and
 * choosing one stores the preference in the language cookie.
 */
const props = withDefaults(
  defineProps<{
    /** menu fits a top bar or a footer. inline shows every language and fits settings. */
    variant?: "menu" | "inline";
    /** Icon only in a menu, language codes in an inline control. */
    compact?: boolean;
    /** A workspace can finish a pending save before navigating or writing the preference. */
    beforeSwitch?: () => Promise<boolean>;
    /** Visible Languages of a public page. When set, these replace the interface languages. */
    languages?: { code: string; to: string; locale: "en" | "ru" }[];
    /** The language this page is reading, when `languages` is set. */
    current?: string;
  }>(),
  { variant: "menu" },
);
const { locale, locales } = useI18n();
const switchLocalePath = useSwitchLocalePath();
const preference = useCookie(languageCookie, { sameSite: "lax", maxAge: 31536000, path: "/" });
// A language is named in itself, so the names are not messages.
const names: Record<string, string> = { ru: "Русский", en: "English" };
const options = computed(() =>
  props.languages
    ? props.languages.map((language) => ({
        code: language.code,
        name: names[language.code] ?? language.code,
        to: language.to,
        locale: language.locale,
      }))
    : locales.value.map(({ code }) => ({
        code,
        name: names[code] ?? code,
        to: switchLocalePath(code),
        locale: code,
      })),
);
const active = computed(() => props.current ?? locale.value);
const router = useRouter();
async function choose(event: MouseEvent, option: (typeof options.value)[number]) {
  if (!props.beforeSwitch) return remember(option.code);
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  if (option.code === active.value || !(await props.beforeSwitch())) return;
  if (!(await router.push(option.to))) remember(option.code);
}
function remember(code: string) {
  if (code === "en" || code === "ru") preference.value = code;
}
</script>
<template>
  <nav
    v-if="variant === 'inline' && options.length > 1"
    class="s-lang"
    :class="{ 's-lang--compact': compact }"
    :aria-label="$t('nav.language')"
  >
    <NuxtLinkLocale
      v-for="o in options"
      :key="o.code"
      :to="o.to"
      :locale="o.locale"
      class="s-lang__option"
      :lang="o.code"
      :aria-label="compact ? o.name : undefined"
      :title="compact ? o.name : undefined"
      :hreflang="o.code"
      :aria-current="o.code === active ? 'true' : undefined"
      @click.capture="choose($event, o)"
      >{{ compact ? o.code.toUpperCase() : o.name }}</NuxtLinkLocale
    >
  </nav>
  <UiMenu
    v-else-if="options.length > 1"
    :label="$t('nav.language')"
    :items="
      options.map((o) => ({
        id: o.code,
        label: o.name,
        to: o.to,
        locale: o.locale,
        hint: o.code === active ? $t('nav.current') : o.code,
      }))
    "
    @select="remember"
  >
    <button
      type="button"
      class="s-lang__trigger"
      :class="{ 's-lang__trigger--compact': compact }"
      :aria-label="$t('nav.language') + ': ' + locale"
    >
      <UiIcon name="globe" :size="compact ? 20 : 14" /><span v-if="!compact">{{ locale }}</span>
      <UiIcon v-if="!compact" name="chevron-down" :size="12" />
    </button>
  </UiMenu>
</template>
<style>
.s-root .s-lang {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  background: var(--s-well);
}
.s-root .s-lang__option {
  display: inline-flex;
  align-items: center;
  min-height: var(--s-control-sm);
  padding: 0 var(--s-2);
  border: 1px solid transparent;
  border-radius: var(--s-radius-xs);
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  font-weight: 600;
}
.s-root .s-lang__option:hover {
  color: var(--s-ink);
}
.s-root .s-lang__option[aria-current] {
  border-color: var(--s-line-strong);
  background: var(--s-raised);
  color: var(--s-ink);
  box-shadow: var(--s-shadow-contact);
}
.s-root .s-lang__trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--s-1);
  height: var(--s-control-sm);
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-pill);
  text-transform: uppercase;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-root .s-lang__trigger:hover,
.s-root .s-lang__trigger[data-state="open"] {
  background: var(--s-hover);
  color: var(--s-ink);
}
.s-root .s-lang__trigger--compact {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
}
.s-root .s-lang--compact,
.s-root .s-lang--compact .s-lang__option {
  border: 0;
  background: none;
  box-shadow: none;
  padding: 0;
}
.s-root .s-lang--compact .s-lang__option {
  font: 490 var(--s-text-xs)/1 var(--s-font-mono);
  justify-content: center;
  min-width: var(--s-control-sm);
  border-radius: var(--s-radius-pill);
}
.s-root .s-lang--compact .s-lang__option[aria-current] {
  color: var(--s-copper);
  font-weight: 650;
}
.s-root .s-lang--compact .s-lang__option:hover {
  background: var(--s-hover);
}
</style>
