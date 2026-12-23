<template>
  <ShowcaseSection id="status" title="Status" :index="3">
    <template #lead>Every state has a shape and a word. Colour only repeats them.</template>
    <ShowcaseSpecimen id="specimen-mastery" label="Mastery · sizes" note="Signal strength, 0 to 4">
      <UiMasteryRing v-for="n in 5" :key="n" :level="n - 1" size="sm" />
      <span class="gap" />
      <UiMasteryRing v-for="n in 5" :key="n" :level="n - 1" />
      <span class="gap" />
      <UiMasteryRing :level="3" size="lg" named />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-verdict" label="Verdict">
      <UiVerdict verdict="strong" /><UiVerdict verdict="partial" /><UiVerdict verdict="weak" />
      <UiVerdict verdict="pending" /><UiVerdict verdict="none" />
      <span class="gap" />
      <UiVerdict verdict="strong" size="sm" glyph-only /><UiVerdict
        verdict="partial"
        size="sm"
        glyph-only
      /><UiVerdict verdict="weak" size="sm" glyph-only />
      <span class="gap" />
      <UiVerdict verdict="strong" size="lg" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-badge-tones" label="Badge · tones">
      <UiBadge>draft</UiBadge>
      <UiBadge tone="stone" pad>ready</UiBadge>
      <UiBadge tone="sage" icon="check">passed</UiBadge>
      <UiBadge tone="ochre" icon="clock">due today</UiBadge>
      <UiBadge tone="oxide" icon="alert">revoked</UiBadge>
      <UiBadge tone="stone" icon="globe">public</UiBadge>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-badge-variants" label="Badge · variants">
      <UiBadge variant="outline">theory</UiBadge>
      <UiBadge variant="outline" tone="stone">exercise</UiBadge>
      <UiBadge variant="outline" tone="oxide" icon="lock">blocked</UiBadge>
      <UiBadge variant="solid">v0.4</UiBadge>
      <UiBadge variant="solid" tone="stone">new</UiBadge>
      <UiBadge variant="solid" tone="sage">complete</UiBadge>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-progress" label="Progress" layout="stack">
      <UiProgress :value="58" label="Track progress" show-value />
      <UiProgress :value="7" :max="15" label="Questions answered" segmented show-value />
      <UiProgress :value="12" :max="12" label="Topics complete" tone="sage" show-value />
      <UiProgress :value="35" label="Lesson read" size="sm" tone="neutral" />
      <UiProgress :value="0" label="Not started" show-value />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-stat"
      label="Stat"
      note="Readouts sit in a description list"
      layout="block"
    >
      <dl class="stats">
        <UiStat label="Topics complete" :value="7" unit="/ 12" live />
        <UiStat label="Due today" :value="4">2 overdue</UiStat>
        <UiStat label="Grills" :value="3" />
        <UiStat label="Strong answers" :value="68" unit="%" />
      </dl>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-pending-skeleton-avatar"
      label="Pending, Skeleton, Avatar"
      note="An avatar shows the picture of the account, or initials when there is none"
    >
      <UiPending label="Waiting" />
      <div class="skeleton"><UiSkeleton :lines="3" /></div>
      <UiAvatar name="Alice Petrova" /><UiAvatar name="hmbanan666" :size="36" />
      <UiAvatar name="Startodel" src="/brand/icon-maskable.svg" :size="36" />
      <UiAvatar name="Alice Petrova" :size="40" round />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.gap {
  width: var(--s-4);
}
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--s-6);
}
.skeleton {
  width: 14rem;
}
</style>
