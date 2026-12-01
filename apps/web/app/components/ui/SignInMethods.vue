<script setup lang="ts">
import type { EmailActions } from "../../composables/useEmailChallenge";
const props = withDefaults(
  defineProps<{
    methods: { email: string | null; github: string | null; google: string | null };
    providers?: { github: boolean; google: boolean };
    actions?: EmailActions;
    specimen?: boolean;
  }>(),
  { providers: () => ({ github: true, google: true }) },
);
const emit = defineEmits<{ changed: []; unlink: [provider: "github" | "google"] }>();
const editing = ref(false);
const rememberLanguage = useSignInLanguage();
const { t } = useI18n();
const rows = computed(() =>
  [
    {
      key: "github" as const,
      label: t("signin.github"),
      link: t("signin.link"),
      unlink: t("signin.unlink"),
      alternative: "google" as const,
    },
    {
      key: "google" as const,
      label: t("signin.google"),
      link: t("signin.linkGoogle"),
      unlink: t("signin.unlinkGoogle"),
      alternative: "github" as const,
    },
  ]
    .filter((row) => props.providers[row.key] || props.methods[row.key])
    .map((row) => ({
      ...row,
      canUnlink: !!(
        (props.actions && props.methods.email) ||
        (props.providers[row.alternative] && props.methods[row.alternative])
      ),
    })),
);
function verified() {
  editing.value = false;
  emit("changed");
}
</script>
<template>
  <div class="s-methods">
    <div class="s-methods__row">
      <div>
        <strong>{{ $t("signin.email") }}</strong>
        <p>{{ methods.email || $t("signin.none") }}</p>
      </div>
      <UiButton v-if="actions" size="sm" @click="editing = !editing">{{
        editing ? $t("common.cancel") : methods.email ? $t("signin.change") : $t("signin.add")
      }}</UiButton>
    </div>
    <UiEmailChallenge v-if="actions && editing" :actions="actions" change @verified="verified" />
    <div v-for="row in rows" :key="row.key" class="s-methods__row">
      <div>
        <strong>{{ row.label }}</strong>
        <p>{{ methods[row.key] || $t("signin.none") }}</p>
      </div>
      <UiButton
        v-if="methods[row.key]"
        size="sm"
        :disabled="!row.canUnlink"
        @click="$emit('unlink', row.key)"
        >{{ row.unlink }}</UiButton
      >
      <form
        v-else
        method="post"
        :action="'/auth/' + row.key"
        @submit="specimen ? $event.preventDefault() : rememberLanguage()"
      >
        <UiButton size="sm" :icon="row.key" type="submit">{{ row.link }}</UiButton>
      </form>
    </div>
    <p v-if="rows.some((row) => methods[row.key] && !row.canUnlink)" class="s-muted">
      {{ $t("signin.lastMethod") }}
    </p>
  </div>
</template>
<style scoped>
.s-methods {
  display: grid;
  gap: var(--s-4);
}
.s-methods__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-3);
  flex-wrap: wrap;
  padding-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-methods__row p {
  color: var(--s-ink-2);
  overflow-wrap: anywhere;
}
</style>
