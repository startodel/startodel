<script setup lang="ts">
import { sampleTopicLessons, screenPath } from "../sample";
import { useSampleFlags } from "../sample-flags";
const { t } = useI18n();
const screens = computed(() => [
  {
    screen: "flags",
    component: "UiFeedbackInbox",
    note: t("showcase.flags.screen"),
  },
]);
const { feedback } = useSampleFlags();
const indexTag = useIndexTag();
const { push: notify } = useToast();
const modal = ref(false);
const hintOpen = ref(true);
const lessons = sampleTopicLessons.map((l, i) => ({
  id: l.id,
  title: l.title,
  blocks: l.blocks,
  minutes: l.minutes,
  read: i < 2,
  to: screenPath("lesson"),
}));
</script>
<template>
  <ShowcaseSection id="feedback" title="Feedback" :index="5" :screens="screens">
    <template #lead
      >Notices stay in the page. Toasts confirm an action and leave. A dialog interrupts only for a
      decision that cannot be undone.</template
    >
    <ShowcaseSpecimen id="specimen-notice" label="Notice" layout="stack">
      <UiNotice title="Waiting for your agent"
        >Paste the prompt into your agent. This page updates when the verdicts arrive.</UiNotice
      >
      <UiNotice tone="info" title="This Track is public"
        >Anyone with the link can read its Lessons.</UiNotice
      >
      <UiNotice tone="success" title="Topic complete"
        >Topic completed. Two Topics are now ready.</UiNotice
      >
      <UiNotice tone="warning" title="3 reviews are overdue">
        Review these Topics today.
        <template #actions><UiButton size="sm">Review now</UiButton></template>
      </UiNotice>
      <UiNotice tone="danger" title="The answer was not saved"
        >Check your connection, then submit again.</UiNotice
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-toast-tones" label="Toast · tones" layout="stack">
      <UiToast title="Copied to clipboard" :dismissible="false" />
      <UiToast tone="success" title="Token created" text="Copy it now. It is shown once." />
      <UiToast tone="warning" title="Session expires in 5 minutes" />
      <UiToast tone="danger" title="Could not revoke the token" text="Try again." />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-toast-live" label="Toast · live">
      <UiButton
        @click="
          notify({
            tone: 'success',
            title: $t('grill.waiting'),
            text: indexTag('question', 7) + ' / ' + $n(15),
          })
        "
        >Show success</UiButton
      >
      <UiButton @click="notify({ title: 'Copied to clipboard' })">Show neutral</UiButton>
      <UiButton
        @click="
          notify({
            tone: 'danger',
            title: 'Could not save',
            text: 'Check your connection.',
            timeout: 0,
          })
        "
        >Show sticky error</UiButton
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-modal"
      label="Modal"
      note="Focus is trapped, Escape closes it and focus returns to the trigger. The description under the title is announced when the dialog opens"
      layout="stack"
      surface="grid"
    >
      <UiModal
        title="Revoke this token?"
        description="Agents that use “laptop” lose access at once. You cannot undo this."
        size="sm"
        inline
      >
        <template #footer
          ><UiButton variant="ghost">Cancel</UiButton
          ><UiButton variant="danger">Revoke token</UiButton></template
        >
      </UiModal>
      <div><UiButton icon="external" @click="modal = true">Open the dialog</UiButton></div>
      <UiModal
        v-model:open="modal"
        title="Finish this grill?"
        description="You answered 12 of 15 Questions."
      >
        <p>Unanswered Questions get no Verdict.</p>
        <template #footer
          ><UiButton variant="ghost" @click="modal = false">Keep answering</UiButton
          ><UiButton variant="primary" @click="modal = false">Finish grill</UiButton></template
        >
      </UiModal>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-tooltip" label="Tooltip" note="On hover and on keyboard focus">
      <UiTooltip text="Copy the prompt"><UiButton icon="copy" label="Copy" /></UiTooltip>
      <UiTooltip text="Submit the answer" kbd="Ctrl Enter" side="right"
        ><UiButton variant="primary">Submit</UiButton></UiTooltip
      >
      <UiTooltip text="Mastery 2 of 4: you can apply it" side="bottom"
        ><button type="button" class="plain"><UiMasteryRing :level="2" /></button
      ></UiTooltip>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-popover" label="Popover" note="Detail that would crowd the page">
      <UiPopover title="Your agent starts a Grill" align="start">
        <template #trigger><UiButton icon="plus">New Grill</UiButton></template>
        <div class="s-stack" style="--s-gap: var(--s-3)">
          <p>Startodel has no model of its own. Ask your agent to open a GrillSession.</p>
          <UiAgentPrompt
            compact
            text="Start a GrillSession of 15 questions on my Track Node.js runtime internals."
            tool="start_grill"
          />
        </div>
      </UiPopover>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-collapsible" label="Collapsible" layout="stack">
      <UiCollapsible v-model:open="hintOpen" title="Hint 1" icon="info">
        <p>Measure the gap between the tick you asked for and the tick you got.</p>
      </UiCollapsible>
      <UiCollapsible :title="indexTag('topic', 4) + ' · Timers and scheduling'">
        <template #meta>3 Lessons</template>
        <UiLessonList :lessons="lessons" />
      </UiCollapsible>
      <UiCollapsible title="Solution" icon="lock" disabled>
        <p>Hidden until you ask.</p>
      </UiCollapsible>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-skeleton-list"
      label="Skeleton list"
      note="Match the shape of what will arrive"
      layout="grid"
    >
      <UiSkeletonList :rows="3" label="Loading Tracks" />
      <UiSkeletonList variant="cards" :rows="2" label="Loading Public Tracks" />
      <UiSkeletonList variant="table" :rows="4" label="Loading reviews" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-lesson-clarity"
      label="UiLessonClarity"
      note="Flag an unclear or difficult Lesson. Edit or withdraw the Flag below."
    >
      <UiLessonClarity :feedback="feedback" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-block-flags" label="UiBlockComments">
      <UiBlockComments :feedback="feedback" />
      <UiBlockComments :feedback="feedback" block-id="cost" :block-label="indexTag('block', 1)" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.plain {
  display: inline-grid;
  place-items: center;
  min-width: var(--s-control-sm);
  min-height: var(--s-control-sm);
}
</style>
