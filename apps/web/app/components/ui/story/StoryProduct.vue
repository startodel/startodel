<template>
  <UiChapter
    id="product"
    :index="4"
    :kicker="$t('story.product.kicker')"
    :title="$t('story.product.title')"
  >
    <UiFacts :columns="3">
      <UiFact tag="01" :title="$t('story.product.task')">{{ $t("story.product.taskText") }}</UiFact>
      <UiFact tag="02" :title="$t('story.product.learn')">{{
        $t("story.product.learnText")
      }}</UiFact>
      <UiFact tag="03" :title="$t('story.product.review')">{{
        $t("story.product.reviewText")
      }}</UiFact>
    </UiFacts>
    <div class="s-cluster">
      <UiButton to="/" icon-right="arrow-right">{{ $t("story.product.action") }}</UiButton>
    </div>
  </UiChapter>
</template>
