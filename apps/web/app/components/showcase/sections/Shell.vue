<script setup lang="ts">
import { specimenEmailActions } from "../signin";
import { useSampleNav, sampleNavTracks, sampleTrack, sampleUser, screenPath } from "../sample";
const sampleNav = useSampleNav();
const { t } = useI18n();
const shellScreens = computed(() => [
  {
    screen: "lesson",
    component: "UiLessonReader",
    note: t("showcase.shellNote"),
  },
  {
    screen: "dashboard",
    component: "UiDashboardOverview",
    note: "The Dashboard: the Next Step, the Tracks, the due Reviews and the latest Activity.",
  },
]);
const collapsed = ref(true);
const { title: trackTitle, sources: trackSources } = sampleTrack;
const userName = sampleUser.name ?? sampleUser.login;
</script>
<template>
  <ShowcaseSection id="shell" title="App shell and layouts" :index="9" :screens="shellScreens">
    <template #lead>{{ $t("showcase.shellLead") }}</template>
    <ShowcaseSpecimen id="specimen-shell-wide" label="Wide · rail open" layout="block" flush>
      <div class="frame">
        <UiAppShell
          learning-space
          :product-links="{
            learning: screenPath('dashboard'),
            boards: screenPath('board-list'),
            hub: screenPath('dashboard'),
          }"
          :items="sampleNav"
          :tracks="sampleNavTracks"
          current-track="node"
          :user="sampleUser"
          :home="{ hash: '#shell' }"
          :crumbs="[{ label: 'Dashboard', to: { hash: '#shell' } }, { label: trackTitle }]"
        >
          <template #actions><UiThemeToggle /></template>
          <UiPageHeader :title="trackTitle" kicker="Track · 12 Topics" />
          <UiEmptyState title="Content area" compact>Screens are composed here.</UiEmptyState>
        </UiAppShell>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-shell-collapsed"
      label="Wide · rail collapsed"
      note="Dark theme scope"
      layout="block"
      flush
    >
      <div class="frame" data-theme="dark">
        <UiAppShell
          v-model:collapsed="collapsed"
          learning-space
          :product-links="{
            learning: screenPath('dashboard'),
            boards: screenPath('board-list'),
            hub: screenPath('dashboard'),
          }"
          :items="sampleNav"
          current="reviews"
          :tracks="sampleNavTracks"
          :user="sampleUser"
          :home="{ hash: '#shell' }"
          :crumbs="[{ label: 'Reviews' }]"
        >
          <UiPageHeader title="Reviews" kicker="4 due today" />
          <UiEmptyState title="Content area" compact>Screens are composed here.</UiEmptyState>
        </UiAppShell>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-shell-narrow"
      label="Narrow · tab bar"
      note="390px container. A place of the product, then a Track page, which has no tab of its own"
      surface="grid"
    >
      <div class="frame frame--phone">
        <UiAppShell
          learning-space
          :product-links="{
            learning: screenPath('dashboard'),
            boards: screenPath('board-list'),
            hub: screenPath('dashboard'),
          }"
          :items="sampleNav"
          current="grills"
          :tracks="sampleNavTracks"
          :user="sampleUser"
          :home="{ hash: '#shell' }"
          :crumbs="[{ label: 'Grills' }]"
        >
          <UiPageHeader title="Grills" kicker="3 sessions" />
          <UiEmptyState title="Content area" compact>Screens are composed here.</UiEmptyState>
        </UiAppShell>
      </div>
      <div class="frame frame--phone" data-theme="dark">
        <UiAppShell
          learning-space
          :product-links="{
            learning: screenPath('dashboard'),
            boards: screenPath('board-list'),
            hub: screenPath('dashboard'),
          }"
          :items="sampleNav"
          :tracks="sampleNavTracks"
          current-track="node"
          :user="sampleUser"
          :home="{ hash: '#shell' }"
          :crumbs="[{ label: 'Dashboard', to: { hash: '#shell' } }, { label: trackTitle }]"
        >
          <UiPageHeader :title="trackTitle" kicker="6 of 12 Topics" />
          <UiEmptyState title="Content area" compact>Screens are composed here.</UiEmptyState>
        </UiAppShell>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-product-switch" label="Product switch" surface="grid">
      <UiProductSwitcher
        space="boards"
        :links="{
          learning: screenPath('dashboard'),
          boards: screenPath('board-list'),
          hub: screenPath('dashboard'),
        }"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-board-shell" label="Board workspace shell" layout="block" flush>
      <div class="frame">
        <UiWorkspaceShell
          kind="boards"
          :user="sampleUser"
          :settings-to="screenPath('settings')"
          :links="{
            learning: screenPath('dashboard'),
            boards: screenPath('board-list'),
            hub: screenPath('dashboard'),
          }"
        >
          <UiPageHeader :title="$t('boards.mine')" />
          <UiEmptyState :title="$t('boards.none')" icon="diagram" compact />
        </UiWorkspaceShell>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-focus-layout"
      label="Focus layout"
      note="One centred column, the logo and a way out. Sign-in and consent"
      surface="grid"
    >
      <div class="frame frame--boxed">
        <UiFocusLayout :home="{ hash: '#shell' }">
          <UiSignInPanel :actions="specimenEmailActions" github-href="#shell" />
        </UiFocusLayout>
      </div>
      <div class="frame frame--phone" data-theme="dark">
        <UiFocusLayout :home="{ hash: '#shell' }">
          <template #actions
            ><UiAvatar :name="userName" :size="24" /><UiButton
              size="sm"
              variant="ghost"
              icon="logout"
              >{{ $t("nav.logout") }}</UiButton
            ></template
          >
          <UiConsentPanel name="ChatGPT" host="chatgpt.com" />
          <template #footer>{{ $t("oauth.disconnectHint") }}</template>
        </UiFocusLayout>
      </div>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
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
</style>
