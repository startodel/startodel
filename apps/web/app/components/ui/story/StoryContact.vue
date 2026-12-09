<template>
  <UiChapter
    id="contact"
    :index="7"
    ground="copper"
    :kicker="$t('story.contact.kicker')"
    :title="$t('story.contact.title')"
    :lead="$t('story.contact.lead')"
  >
    <div class="s-stack">
      <div class="s-cluster">
        <UiButton variant="primary" size="lg" icon="telegram" href="https://t.me/hmbanan666">{{
          $t("story.contact.action")
        }}</UiButton>
        <a class="s-link" href="https://kosarev.space">{{ $t("story.contact.site") }}</a>
        <a class="s-link" href="https://github.com/hmbanan666">{{ $t("story.contact.github") }}</a>
      </div>
      <small class="s-muted">{{ $t("story.contact.handle") }}</small>
    </div>
  </UiChapter>
</template>
