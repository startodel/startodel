<script setup lang="ts">
import { localizedPath } from "../../../shared/locale";
import {
  publishedScene,
  type BoardSharing,
  type BoardShareAction,
} from "../../ui-types/board-workspace";

const props = defineProps<{ revision: number; sharing: BoardSharing }>();
defineEmits<{ close: []; share: [action?: BoardShareAction] }>();
const origin = usePublicOrigin();
const { locale } = useI18n();
const url = (version: string) => origin.value + localizedPath("/b/" + version, locale.value);
const agree = ref(false);
const checked = ref(false);
const reviewing = ref(false);
const revoke = ref<string>();
const selected = ref<string>();
const links = computed(() => props.sharing.links);
const proposal = computed(() => links.value?.preview);
const scene = computed(() => proposal.value && publishedScene("review", proposal.value.snapshot));
const stale = computed(() => proposal.value && props.revision > proposal.value.revision);
const item = computed(
  () =>
    scene.value &&
    [...scene.value.nodes, ...scene.value.edges].find((i) => i.id === selected.value),
);
function reset() {
  agree.value = checked.value = reviewing.value = false;
  revoke.value = selected.value = undefined;
}
watch(() => props.sharing.busy, reset);
</script>
<template>
  <UiModal
    open
    :title="reviewing ? $t('boards.review') : $t('boards.links')"
    @update:open="!$event && $emit('close')"
  >
    <UiSkeletonList v-if="sharing.busy" />
    <UiNotice
      v-else-if="sharing.problem || stale || !links"
      tone="warning"
      :title="stale || sharing.problem === 'stale' ? $t('boards.stale') : $t('boards.linkFailed')"
    >
      <template #actions
        ><UiButton @click="$emit('share')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <template v-else-if="reviewing && proposal && scene">
      <p>{{ $t("boards.audience") }}</p>
      <p>{{ $t("boards.excluded") }}</p>
      <div class="s-board-review">
        <h3>{{ scene.name }}</h3>
        <div class="s-board-review__canvas">
          <UiBoardCanvas
            workspace
            readonly
            fit-overview
            :label="scene.name"
            :nodes="scene.nodes"
            :edges="scene.edges"
            :selected="selected"
            @select="selected = $event"
          />
        </div>
        <div v-if="item" aria-live="polite">
          <p><strong>{{ item.content.label }}</strong> · {{ item.content.explanation }}</p>
          <UiBoardDetails v-if="item.content.details" :blocks="item.content.details" />
        </div>
        <p class="s-eyebrow">{{ $t("boards.cards") }}</p>
        <template v-for="node in scene.nodes" :key="node.id">
          <div>
            <strong>{{ node.content.label }}</strong>
            <p>{{ node.content.explanation }}</p>
            <UiBoardDetails v-if="node.content.details" :blocks="node.content.details" />
          </div>
          <div v-for="edge in scene.edges.filter((e) => e.from === node.id)" :key="edge.id">
            <UiIcon name="arrow-right" /> <strong>{{ edge.content.label }}</strong> ·
            {{ scene.nodes.find((n) => n.id === edge.to)?.content.label }}
            <p>{{ edge.content.explanation }}</p>
            <UiBoardDetails v-if="edge.content.details" :blocks="edge.content.details" />
          </div>
        </template>
        <p v-if="scene.steps.length" class="s-eyebrow">{{ $t("boards.steps") }}</p>
        <p v-for="(step, index) in scene.steps" :key="step.id">
          {{ index + 1 }}. {{ step.label }} ·
          {{ [...scene.nodes, ...scene.edges].find((i) => i.id === step.targetId)?.content.label }}
        </p>
      </div>
      <UiTermsCheckbox v-if="!links.accepted" v-model="agree" />
      <UiCheckbox v-model="checked">{{ $t("boards.reviewed") }}</UiCheckbox>
    </template>
    <template v-else>
      <p>{{ $t("boards.audience") }}</p>
      <UiButton v-if="proposal" icon="eye" @click="reviewing = true">
        {{ $t("boards.preview", { revision: proposal.revision }) }}
      </UiButton>
      <p v-else-if="!links.items.length">{{ $t("boards.emptyHint") }}</p>
      <div v-for="link in links.items" :key="link.versionId" class="s-board-review">
        <UiCopyField
          :value="url(link.versionId)"
          :label="$t('boards.version', { revision: link.revision })"
        />
        <template v-if="revoke === link.versionId">
          <p>{{ $t("boards.revokeHint") }}</p>
          <div class="s-board-review__actions">
            <UiButton size="sm" @click="reset">{{ $t("common.cancel") }}</UiButton>
            <UiButton
              size="sm"
              variant="danger"
              @click="$emit('share', { versionId: link.versionId })"
              >{{ $t("boards.stop") }}</UiButton
            >
          </div>
        </template>
        <div v-else class="s-board-review__actions">
          <UiButton size="sm" :href="url(link.versionId)">{{ $t("boards.openVersion") }}</UiButton>
          <UiButton size="sm" variant="ghost" icon="link-off" @click="revoke = link.versionId">{{
            $t("boards.revoke")
          }}</UiButton>
        </div>
      </div>
    </template>
    <template v-if="reviewing && proposal && !stale && !sharing.problem && !sharing.busy" #footer>
      <UiButton @click="reset">{{ $t("common.cancel") }}</UiButton>
      <UiButton
        variant="primary"
        :disabled="!checked || !(links?.accepted || agree)"
        @click="$emit('share', { review: proposal.review, agree })"
        >{{ $t("boards.publish") }}</UiButton
      >
    </template>
  </UiModal>
</template>
<style scoped>
.s-board-review {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  overflow-wrap: anywhere;
}
.s-board-review__canvas {
  height: 20rem;
}
.s-board-review__canvas :deep(.s-board-scene) {
  min-height: 0;
}
.s-board-review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2);
}
.s-board-review strong,
.s-board-review h3 {
  color: var(--s-ink);
}
.s-board-review p {
  white-space: pre-wrap;
}
</style>
