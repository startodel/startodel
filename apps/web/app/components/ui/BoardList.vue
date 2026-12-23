<script setup lang="ts">
import type { BoardListing } from "../../ui-types/board-workspace";
defineProps<{ list: BoardListing; creating?: boolean; failed?: boolean; samplePath?: string }>();
defineEmits<{ load: []; create: [name: string] }>();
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
  <div class="s-stack">
    <UiPageHeader :title="$t('boards.mine')" :description="$t('boards.intro')">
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
          <UiIcon name="diagram" :size="23" />
          <h2>{{ item.name }}</h2>
          <time class="s-label" :datetime="item.updatedAt">{{
            $t("boards.updated", { date: date.format(new Date(item.updatedAt)) })
          }}</time>
          <span class="s-label">#{{ item.id.slice(-6) }}</span>
          <UiIcon name="arrow-right" :size="18" />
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
.s-boards {
  display: grid;
  list-style: none;
  padding: 0;
  gap: var(--s-3);
}
.s-boards__link {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
  gap: var(--s-4);
  align-items: center;
  padding: var(--s-5);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  color: var(--s-stone);
  box-shadow: var(--s-shadow-contact);
}
.s-boards__link:hover {
  border-color: var(--s-stone);
  box-shadow: var(--s-shadow-lift);
}
.s-boards__link h2 {
  font: 550 var(--s-text-xl)/1.35 var(--s-font-read);
  color: var(--s-ink);
  overflow-wrap: anywhere;
}
@container s-main (width < 44rem) {
  .s-boards__link {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s-2);
    padding: var(--s-4);
  }
  .s-boards__link > :first-child {
    display: none;
  }
  .s-boards__link > :last-child {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
  }
}
</style>
