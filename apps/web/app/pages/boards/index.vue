<script setup lang="ts">
definePageMeta({ layout: "workspace" });
const { t } = useI18n();
const localePath = useLocalePath();
useHead({ title: t("boards.mine") });
const { list, load } = useBoardList();
onMounted(load);
const creating = ref(false);
const failed = ref(false);
let intent: { name: string; requestId: string } | undefined;
let active = true;
onScopeDispose(() => {
  active = false;
});
async function create(name: string) {
  if (creating.value || !name.trim()) return;
  creating.value = true;
  failed.value = false;
  try {
    if (intent?.name !== name.trim())
      intent = { name: name.trim(), requestId: crypto.randomUUID() };
    const receipt = await $fetch("/api/boards", {
      method: "POST",
      body: intent,
      retry: 0,
      timeout: 15000,
    });
    if (!("id" in receipt)) throw new Error("Board unavailable");
    if (active) await navigateTo(localePath("/boards/" + receipt.id));
  } catch {
    failed.value = true;
  } finally {
    creating.value = false;
  }
}
</script>
<template>
  <UiBoardList :list="list" :creating="creating" :failed="failed" @load="load" @create="create" />
</template>
