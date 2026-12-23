<script setup lang="ts">
import type { BoardListing } from "../../ui-types/board-workspace";
const props = defineProps<{
  list: BoardListing;
  creating?: boolean;
  failed?: boolean;
  samplePath?: string;
}>();
defineEmits<{ load: []; create: [name: string] }>();
const duplicates = computed(
  () =>
    new Set(
      [...Map.groupBy(props.list.items, (item) => item.name)]
        .filter(([, items]) => items.length > 1)
        .map(([name]) => name),
    ),
);
const name = ref("");
const adding = ref(false);
const input = useTemplateRef("input");
async function start() {
  adding.value = true;
  await nextTick();
  input.value?.focus();
}
const { locale } = useI18n();
const date = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }),
);
</script>
<template>
  <div class="s-stack s-shelf">
    <UiPageHeader :title="$t('boards.mine')">
      <UiIcon name="lock" />{{ $t("boards.intro") }}
      <template #actions>
        <UiButton v-if="!adding" variant="primary" icon="plus" @click="start">{{
          $t("boards.new")
        }}</UiButton>
      </template>
    </UiPageHeader>
    <form
      v-if="adding"
      class="s-boards__form"
      @submit.prevent="$emit('create', name.trim())"
      @keydown.esc="!creating && (adding = false)"
    >
      <UiField :label="$t('boards.name')">
        <UiInput ref="input" v-model="name" maxlength="100" required :disabled="creating" />
      </UiField>
      <UiButton type="submit" variant="primary" :loading="creating" :disabled="!name.trim()">{{
        $t("boards.create")
      }}</UiButton>
      <UiButton variant="ghost" :disabled="creating" @click="adding = false">{{
        $t("common.cancel")
      }}</UiButton>
      <UiNotice v-if="failed" tone="danger" :title="$t('boards.createFailed')" />
    </form>
    <UiEmptyState
      v-if="!list.items.length && !list.more && !list.loading && !list.failed"
      :title="$t('boards.none')"
      icon="diagram"
      >{{ $t("boards.emptyHint") }}</UiEmptyState
    >
    <ul v-if="list.items.length" class="s-boards">
      <li v-for="item in list.items" :key="item.id">
        <NuxtLinkLocale class="s-boards__link" :to="samplePath ?? '/boards/' + item.id">
          <span class="s-boards__preview s-grid"><UiIcon name="diagram" :size="28" /></span>
          <div>
            <h2>{{ item.name }}</h2>
            <time class="s-label" :datetime="item.updatedAt">{{
              $t("boards.updated", { date: date.format(new Date(item.updatedAt)) })
            }}</time>
            <span v-if="duplicates.has(item.name)" class="s-label">
              · #{{ item.id.slice(-6) }}</span
            >
          </div>
          <UiIcon name="chevron-right" :size="18" />
        </NuxtLinkLocale>
      </li>
    </ul>
    <UiNotice v-if="list.failed" tone="danger" :title="$t('boards.load')">
      <template #actions
        ><UiButton @click="$emit('load')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiSkeletonList v-else-if="list.loading || (!list.items.length && list.more)" />
    <div v-else-if="list.more">
      <UiButton @click="$emit('load')">{{ $t("boards.more") }}</UiButton>
    </div>
  </div>
</template>
<style scoped>
.s-boards__form {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2);
  align-items: end;
  padding: var(--s-5);
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
}
.s-boards__form .s-field {
  flex: 1 1 17rem;
}
.s-boards__form .s-notice {
  flex-basis: 100%;
}
.s-shelf {
  max-width: 54.25rem;
  margin-inline: auto;
  padding-top: clamp(0px, 9vh - var(--s-10), 78px);
}
.s-shelf :deep(.s-page-header) {
  align-items: center;
  border: 0;
  padding: 0;
  gap: var(--s-3);
}
.s-shelf :deep(.s-page-header__title) {
  font: 645 clamp(26px, 5cqi, 42px)/1.21 var(--s-font-read);
  letter-spacing: -0.04em;
}
.s-shelf :deep(.s-page-header__description) {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  font: 490 12px/1.55 var(--s-font-mono);
}
.s-shelf :deep(.s-page-header__actions .s-button) {
  min-height: 44px;
  border-radius: var(--s-radius-sm);
  font-size: 13px;
}
.s-boards {
  list-style: none;
  padding: 0;
  border-top: 1px solid var(--s-line);
}
.s-boards__link {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 28px;
  align-items: center;
  padding-block: 22px;
  border-bottom: 1px solid var(--s-line);
  color: var(--s-ink);
}
.s-boards__link:hover {
  color: var(--s-copper);
}
.s-boards__link h2 {
  font: 590 23px/1.4 var(--s-font-read);
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
  margin-bottom: 7px;
}
.s-boards__preview {
  display: grid;
  place-items: center;
  width: 142px;
  aspect-ratio: 1.75;
  border-radius: var(--s-radius-sm);
  border: 1px solid var(--s-line);
  background-color: var(--s-surface);
  background-size: 10px 10px;
  color: var(--s-stone);
}
.s-boards__link .s-label {
  font: 490 12px/1.55 var(--s-font-mono);
  color: var(--s-muted);
}
@container s-main (width < 44rem) {
  .s-boards__link {
    gap: var(--s-3);
  }
  .s-boards__link h2 {
    font-size: var(--s-text-lg);
  }
  .s-boards__preview {
    width: 72px;
  }
  .s-boards__link .s-label {
    font-size: 11px;
  }
  .s-shelf {
    padding-top: var(--s-2);
  }
  .s-shelf :deep(.s-page-header__main) {
    flex: 1 1 9rem;
  }
  .s-shelf :deep(.s-page-header__actions .s-button) {
    padding-inline: var(--s-2);
    font-size: var(--s-text-xs);
  }
}
</style>
