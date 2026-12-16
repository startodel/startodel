<script setup lang="ts">
import { useLearningRadioSession } from "../../../radio/session";
import { sampleConnectAgents, sampleTrack, sampleUser } from "../sample";
const radioEnabled = useLearningRadioSession()?.enabled ?? false;
const indexTag = useIndexTag();
const { push: notify } = useToast();
const tab = ref("lessons");
const segment = ref<"board" | "list">("board");
const page = ref(3);
const { title: trackTitle, sources: trackSources } = sampleTrack;
const step = ref("goals");
const steps = [
  { id: "stack", label: "Stack", hint: "What you work with" },
  { id: "goals", label: "Goals", hint: "What you want next" },
  { id: "grade", label: "Grade", hint: "Where you stand" },
];
</script>
<template>
  <ShowcaseSection id="navigation" title="Navigation" :index="6">
    <ShowcaseSpecimen
      v-if="radioEnabled"
      id="specimen-learning-radio"
      label="Learning radio"
      note="A quiet, opt-in player for the learning shell."
    >
      <LazyUiNavRadio preview />
      <LazyUiLearningRadio preview />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-tabs"
      label="Tabs"
      note="Arrow keys move between tabs"
      layout="stack"
    >
      <UiTabs
        v-model="tab"
        label="Topic sections"
        :tabs="[
          { id: 'lessons', label: 'Lessons', count: 4 },
          { id: 'grills', label: 'Grills', count: 2 },
          { id: 'history', label: 'History' },
          { id: 'notes', label: 'Notes', disabled: true },
        ]"
      >
        <template #lessons><p class="s-muted">Four Lessons, two read.</p></template>
        <template #grills><p class="s-muted">Two Grills, the last one 9 strong of 15.</p></template>
        <template #history><p class="s-muted">Every change of Mastery, newest first.</p></template>
      </UiTabs>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-segmented" label="Segmented" note="A view switch with no panels">
      <UiSegmented
        v-model="segment"
        label="Track view"
        :options="[
          { id: 'board', label: 'Board', icon: 'track' },
          { id: 'list', label: 'List', icon: 'list' },
        ]"
      />
      <UiThemeToggle />
      <UiLanguageSwitcher variant="inline" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-menu"
      label="Menu"
      note="Opens on click, Enter or the down arrow"
    >
      <UiMenu
        label="Track"
        align="start"
        :items="[
          { id: 'publish', label: 'Publish', icon: 'globe' },
          { id: 'copy', label: 'Copy link', icon: 'link', hint: 'L' },
          { id: 'archive', label: 'Archive', icon: 'box', disabled: true },
          { id: 'delete', label: 'Delete Track', icon: 'trash', danger: true, separated: true },
        ]"
        @select="notify({ title: 'Menu: ' + $event })"
      >
        <UiButton icon="more">Track actions</UiButton>
      </UiMenu>
      <UiLanguageSwitcher />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-pagination" label="Pagination" layout="stack">
      <UiPagination v-model:page="page" :total="240" :per-page="20" label="Tracks" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-breadcrumbs"
      label="Breadcrumbs"
      note="Lesson breadcrumbs wrap between levels and keep the whole name."
    >
      <UiBreadcrumbs
        wrap
        :items="[
          { label: 'Tracks', to: { hash: '#navigation' } },
          {
            label: 'TypeScript internals',
            to: { hash: '#navigation' },
          },
          { label: indexTag('topic', 3) + ' Control flow narrowing' },
        ]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-stepper"
      label="Stepper"
      note="Completed steps can be revisited. Steps ahead cannot be pressed"
      layout="stack"
    >
      <UiStepper v-model="step" :steps="steps" label="Onboarding steps" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-steps"
      label="Steps"
      note="Instructions in order. A step that is done carries signal"
      layout="stack"
    >
      <UiSteps label="How to connect">
        <UiStep title="Copy the URL." done>
          <UiCopyField label="Connection URL" value="https://startodel.com/mcp" />
        </UiStep>
        <UiStep title="Open your agent’s connectors and paste the URL.">
          <div><UiButton size="sm" icon-right="external">Open the agent</UiButton></div>
        </UiStep>
        <UiStep
          title="From your client, open the sign-in window, sign in to Startodel, and select “Allow”."
        />
      </UiSteps>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-connect-agent"
      label="Connect an agent"
      note="The MCP URL, the steps of each client, a connected list that can add another, and a personal token as the fallback"
      layout="grid"
    >
      <UiConnectAgent
        endpoint="https://startodel.com/mcp"
        :prompt="$t('next.buildPrompt', { goals: $t('onboarding.internals') })"
        :next="{ hash: '#navigation' }"
      />
      <UiConnectAgent
        endpoint="https://startodel.com/mcp"
        :agents="sampleConnectAgents"
        :prompt="$t('next.buildPrompt', { goals: $t('onboarding.internals') })"
        :next="{ hash: '#navigation' }"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-top-bar"
      label="Top bar"
      note="The bar of the app shell: the way back from a Track with an action a page may add, then a place of the product. A narrow shell adds the mark and the avatar, because the rail is gone"
      surface="grid"
    >
      <div class="frame frame--boxed frame--bar">
        <UiTopBar
          :home="{ hash: '#navigation' }"
          :user="sampleUser"
          :crumbs="[{ label: 'Dashboard', to: { hash: '#navigation' } }, { label: trackTitle }]"
        >
          <UiButton size="sm" icon="grill">Start grill</UiButton>
        </UiTopBar>
      </div>
      <div class="frame frame--bar frame--phone">
        <UiTopBar
          :home="{ hash: '#navigation' }"
          :user="sampleUser"
          :crumbs="[{ label: 'Reviews' }]"
        />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-site-header"
      label="Site header · signed out and signed in"
      layout="block"
      flush
    >
      <UiSiteHeader
        :home="{ hash: '#navigation' }"
        sign-in="#navigation"
        :dashboard="{ hash: '#navigation' }"
      />
      <UiSiteHeader
        :home="{ hash: '#navigation' }"
        sign-in="#navigation"
        :dashboard="{ hash: '#navigation' }"
        :user="{ name: 'Alice Petrova', login: 'alice' }"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-footer" label="Footer" layout="block" flush>
      <UiFooter
        :links="[
          { label: 'Terms of Use', to: { hash: '#navigation' } },
          { label: $t('legal.contact'), href: legalContactHref },
          { label: $t('legal.privacy'), to: '/privacy' },
          { label: 'Publishing rules', to: { hash: '#navigation' } },
          { label: 'Source', href: 'https://github.com/startodel/startodel' },
          { label: $t('nav.youtube'), href: youtubeChannel },
        ]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-site-layout"
      label="Site layout"
      note="The frame of every public page: the header, the page container and the footer"
      layout="block"
      flush
    >
      <div class="frame frame--site">
        <UiSiteLayout
          :home="{ hash: '#navigation' }"
          sign-in="#navigation"
          :how="{ hash: '#navigation' }"
          :terms="{ hash: '#navigation' }"
          :rules="{ hash: '#navigation' }"
        >
          <div class="s-page"><p class="s-muted">A public page renders here.</p></div>
        </UiSiteLayout>
      </div>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.frame--site {
  --s-shell-height: 16rem;
}
.frame--site .s-page {
  padding-block: var(--s-8);
}
.frame {
  --s-shell-height: 30rem;
  width: 100%;
  background: var(--s-bg);
  color: var(--s-ink);
}
.frame--phone {
  --s-shell-height: 40rem;
  width: 390px;
  max-width: 100%;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-lg);
  overflow: hidden;
  box-shadow: var(--s-shadow-float);
}
.frame--boxed {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-lg);
  overflow: hidden;
}
.frame--bar {
  container: s-shell / inline-size;
}
</style>
