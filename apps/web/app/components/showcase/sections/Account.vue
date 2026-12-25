<script setup lang="ts">
import { specimenEmailActions } from "../signin";
import { activeConnections } from "../../../utils/connect-agents";
import { sampleTokens, screenPath } from "../sample";
import { sampleConnectedApps } from "../sample-specimens";
const accountScreens = [
  {
    screen: "track-reset",
    component: "UiTrackReset",
    note: "The learner checks which results will be erased before starting over.",
  },
  {
    screen: "settings",
    component: "UiSettings",
    note: "The Settings page: every group in its order. The page fills the groups that hold data.",
  },
  {
    screen: "settings",
    component: "UiPublicProfileSettings",
    note: "The Public Profile form on the Settings page, with its pinned Tracks.",
  },
];
const agreed = ref(true);
const methodsEditing = useTemplateRef<HTMLElement>("methodsEditing");
// UiSignInMethods keeps the editor closed until its first button is pressed and has no prop for it.
onMounted(() => methodsEditing.value?.querySelector("button")?.click());
const initial = activeConnections(sampleConnectedApps, sampleTokens);
const connections = ref(initial);
const disconnected = computed(() => connections.value.length < initial.length);
function remove(id: string) {
  connections.value = connections.value.filter((c) => c.id !== id);
}
</script>
<template>
  <ShowcaseSection id="account" title="Account and sign-in" :index="14" :screens="accountScreens">
    <template #lead
      >A learner signs in with Google, GitHub or a code sent by email. One method always stays, so
      the account cannot be locked out.</template
    >
    <ShowcaseSpecimen
      id="specimen-product-hub"
      label="Product hub"
      note="Learning and Boards are independent choices in the same account. Owner data is supplied by the page."
      layout="block"
    >
      <div class="main">
        <UiProductHub
          has-track
          connected
          boards-available
          :latest-board="{ title: 'Shutter speeds', to: screenPath('board-workspace') }"
          :learning-to="screenPath('dashboard')"
          :boards-to="screenPath('board-list')"
          :settings-to="screenPath('settings')"
          :connections-to="screenPath('settings')"
        />
      </div>
      <div class="main">
        <UiProductHub
          :has-track="false"
          :connected="false"
          boards-available
          :learning-to="screenPath('dashboard')"
          :boards-to="screenPath('board-list')"
          :settings-to="screenPath('settings')"
          :connect-to="screenPath('connect')"
        />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-settings-group"
      label="Settings group and row"
      note="A titled group with its controls. The title sits beside them in a wide container"
      layout="block"
    >
      <div class="main">
        <UiSettingsGroup title="Interface" text="Saved in this browser.">
          <UiSettingsRow label="Theme"><UiThemeToggle /></UiSettingsRow>
          <UiSettingsRow
            ><UiSwitch v-model="agreed">Animate current on the Track board</UiSwitch></UiSettingsRow
          >
        </UiSettingsGroup>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-agent-identity"
      label="UiAgentIdentity"
      note="The client as it names itself in MCP initialize and its most recent activity"
      layout="stack"
    >
      <UiAgentIdentity
        v-for="row in sampleTokens"
        :key="row.id"
        via="token"
        :name="row.clientName"
        :version="row.clientVersion"
        :token-name="row.name"
        :last-active-at="row.lastUsedAt"
      />
      <UiAgentIdentity
        v-for="row in sampleConnectedApps"
        :key="row.id"
        via="oauth"
        :name="row.clientName"
        :version="row.clientVersion"
        :last-active-at="row.lastActiveAt"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-sign-in-methods"
      label="Sign-in methods"
      note="A provider can be disconnected when another available method remains"
      layout="grid"
    >
      <div class="state">
        <p class="s-label">Email only</p>
        <UiSignInMethods
          specimen
          :methods="{ email: 'learner@example.org', github: null, google: null }"
          :actions="specimenEmailActions"
        />
      </div>
      <div class="state">
        <p class="s-label">GitHub only</p>
        <UiSignInMethods
          specimen
          :methods="{ email: null, github: 'alice', google: null }"
          :actions="specimenEmailActions"
        />
      </div>
      <div class="state">
        <p class="s-label">All methods connected</p>
        <UiSignInMethods
          specimen
          :methods="{
            email: 'learner@example.org',
            github: 'alice',
            google: 'learner@example.org',
          }"
          :actions="specimenEmailActions"
        />
      </div>
      <div ref="methodsEditing" class="state">
        <p class="s-label">Changing the email</p>
        <UiSignInMethods
          specimen
          :methods="{ email: 'learner@example.org', github: 'alice', google: null }"
          :actions="specimenEmailActions"
        />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-email-challenge"
      label="Email challenge"
      note="The email step, the code step with its resend timer, and a change of address in Settings"
      layout="grid"
    >
      <div class="state">
        <p class="s-label">Email</p>
        <UiEmailChallenge :actions="specimenEmailActions" />
      </div>
      <div class="state">
        <p class="s-label">Code</p>
        <UiEmailChallenge
          :actions="specimenEmailActions"
          :initial="{ id: 'sample', email: 'learner@example.org' }"
        />
      </div>
      <div class="state">
        <p class="s-label">Change</p>
        <UiEmailChallenge :actions="specimenEmailActions" change />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-sign-in-panel"
      label="Sign-in panel"
      note="A code that was sent, a link that has expired, and the panel when email sign-in is unavailable"
      layout="grid"
    >
      <div class="state">
        <p class="s-label">Code sent</p>
        <div>
          <UiSignInPanel
            :actions="specimenEmailActions"
            :initial="{ id: 'sample', email: 'learner@example.org' }"
            specimen
          />
        </div>
      </div>
      <div class="state">
        <p class="s-label">Expired link</p>
        <div>
          <UiSignInPanel
            :actions="specimenEmailActions"
            link-state="error"
            :message="$t('signin.expired')"
            specimen
          />
        </div>
      </div>
      <div class="state">
        <p class="s-label">Email unavailable</p>
        <div><UiSignInPanel specimen /></div>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-provider-sign-in"
      label="Provider sign-in"
      note="Starts the provider flow and keeps the interface language across the round trip"
    >
      <UiProviderSignIn specimen />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-consent-panel"
      label="Consent panel"
      note="What an app asks for before it may act for the learner. A known redirect host can name the product. Anything else keeps the name the app sent"
      layout="grid"
    >
      <div class="state">
        <p class="s-label">Named app</p>
        <UiConsentPanel name="ChatGPT" host="chatgpt.com" />
      </div>
      <div class="state">
        <p class="s-label">Known redirect</p>
        <UiConsentPanel name="Cursor" host="www.cursor.com" />
      </div>
      <div class="state">
        <p class="s-label">Unknown redirect</p>
        <UiConsentPanel name="Cursor" host="agent.example.org" />
      </div>
      <div class="state">
        <p class="s-label">Unnamed app</p>
        <UiConsentPanel :name="null" host="agent.example.org" />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-connections"
      label="Connections"
      note="OAuth apps and personal MCP Tokens with current access to the learner’s data"
      layout="stack"
    >
      <div class="state">
        <p class="s-label">Connected</p>
        <UiConnections
          :connect-to="screenPath('connect') + '?state=settings'"
          :connections="connections"
          @disconnect="remove"
          @revoke="remove"
        />
        <p v-if="disconnected">
          <UiButton size="sm" variant="ghost" icon="plus" @click="connections = initial"
            >Reset</UiButton
          >
        </p>
      </div>
      <div class="state">
        <p class="s-label">None</p>
        <UiConnections :connect-to="screenPath('connect') + '?state=settings'" :connections="[]" />
      </div>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.main {
  container: s-main / inline-size;
}
.state {
  display: grid;
  gap: var(--s-3);
  align-content: start;
  min-width: 0;
}
</style>
