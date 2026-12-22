<template>
  <ShowcaseSection id="actions" title="Actions" :index="1">
    <template #lead
      >One primary action per view. It is the only filled copper on the screen.</template
    >
    <ShowcaseSpecimen id="specimen-button-variants" label="Button · variants">
      <UiButton variant="primary">Start grill</UiButton>
      <UiButton>Open track</UiButton>
      <UiButton variant="ghost">Skip</UiButton>
      <UiButton variant="danger">Revoke token</UiButton>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-button-typography"
      label="Button · control and reading typography"
      note="Use reading typography for an action at the end of a passage. Other controls keep Martian Mono."
    >
      <UiButton variant="primary" icon="check">{{ $t("lesson.markRead") }}</UiButton>
      <UiButton variant="primary" typography="reading" icon="check">{{
        $t("lesson.markRead")
      }}</UiButton>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-button-sizes" label="Button · sizes and icons">
      <UiButton size="sm" icon="plus">Small</UiButton>
      <UiButton icon="copy">Medium</UiButton>
      <UiButton size="lg" variant="primary" icon-right="arrow-right">Continue lesson</UiButton>
      <UiButton icon="copy" label="Copy" />
      <UiButton variant="ghost" icon="more" label="More" />
      <UiButton size="sm" variant="ghost" icon="x" label="Close" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-button-states" label="Button · states">
      <UiButton variant="primary" loading>Saving</UiButton>
      <UiButton loading>Checking</UiButton>
      <UiButton variant="primary" disabled>Submit answer</UiButton>
      <UiButton disabled>Reveal solution</UiButton>
      <UiButton href="https://github.com/startodel/startodel" icon="github" icon-right="external"
        >Link button</UiButton
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-button-block" label="Button · block" layout="stack">
      <UiButton variant="primary" size="lg" icon="github" block>Sign in with GitHub</UiButton>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-share"
      label="Share"
      note="A secondary action beside the primary one. The menu copies the link, opens Telegram or X with a short text and the link, or copies that text. A browser with a share sheet gets it as the last item"
    >
      <UiButton variant="primary" size="lg" icon-right="arrow-right">Start Track</UiButton>
      <UiShare
        size="lg"
        url="https://startodel.com/t/typescript-internals"
        title="TypeScript internals"
        text="A free Track on Startodel: 9 Topics, 31 Lessons, ≈ 4.5 h"
      />
      <UiShare url="https://startodel.com/t/typescript-internals" title="TypeScript internals" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-kbd" label="Kbd" note="Keys that act on the current view">
      <span class="s-muted">Choose an option</span><UiKbd>1</UiKbd><UiKbd>2</UiKbd><UiKbd>3</UiKbd>
      <span class="s-muted">Submit</span><UiKbd>Ctrl</UiKbd><UiKbd>Enter</UiKbd>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
