<script setup lang="ts">
const live = ref(false);
const boxes = computed(() => (live.value ? [1, 2, 0, 1, 0] : [0, 2, 0, 1, 0]));
const earned = [
  "",
  "Read every Lesson",
  "Pass every Quiz",
  "Explain it in a Grill",
  "Explain it in a Grill",
];
</script>
<template>
  <ShowcaseSection id="story" title="Story pages" :index="16">
    <template #lead
      >The frame of a page that explains the product from top to bottom, such as the Landing. A
      story is a run of numbered chapters. A chapter holds facts or exhibits, never loose
      markup.</template
    >
    <ShowcaseSpecimen
      id="specimen-chapter"
      label="Chapter"
      note="A numbered kicker on a trace, one heading and one lead line. Odd chapters sit on the board, even ones on the surface, and the copper ground asks for the action"
      layout="block"
      flush
    >
      <div class="story">
        <UiChapter
          :index="1"
          kicker="Problem"
          title="AI chat explains. It does not teach."
          lead="One lead line says what the chapter proves."
        >
          <UiFacts signal="off" :columns="2">
            <UiFact title="No plan">Five threads. Which Topic comes next?</UiFact>
            <UiFact title="Forgetting">It was clear last week. What about today?</UiFact>
          </UiFacts>
        </UiChapter>
        <UiChapter :index="2" kicker="Solution" title="One Track instead of a hundred chats.">
          <UiFacts signal="live" :columns="2">
            <UiFact tag="Plan" icon="track" title="Track Graph"
              >The next Topic is always known.</UiFact
            >
            <UiFact tag="Memory" icon="review" title="Reviews"
              >A Topic comes back before you forget it.</UiFact
            >
          </UiFacts>
        </UiChapter>
        <UiChapter :index="3" ground="copper" kicker="Start" title="Build your first Track.">
          <div class="s-cluster">
            <UiButton variant="primary" size="lg">Primary action</UiButton>
            <UiButton size="lg">Second action</UiButton>
          </div>
        </UiChapter>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-facts"
      label="Facts"
      note="Short facts under their own traces. Off is a dashed trace from an open pad, live is a copper trace from a filled pad, and no signal is a plain rule"
      layout="stack"
    >
      <div class="story story--wide">
        <UiFacts signal="off" :columns="3" label="What is missing">
          <UiFact title="No plan">Five threads. Which Topic comes next?</UiFact>
          <UiFact title="Chaos">The good explanation is buried in an old chat.</UiFact>
          <UiFact title="No progress">You read the code. Can you write it?</UiFact>
        </UiFacts>
      </div>
      <div class="story story--wide">
        <UiFacts signal="live" :columns="3" label="What works">
          <UiFact tag="Plan" icon="track" title="Track Graph">Prerequisites come first.</UiFact>
          <UiFact tag="Order" icon="lesson" title="Lessons"
            >Theory, code and Quizzes in one place.</UiFact
          >
          <UiFact tag="Progress" icon="progress" title="Mastery"
            >A level from 0 to 4 for every Topic.</UiFact
          >
        </UiFacts>
      </div>
      <div class="story story--wide">
        <UiFacts :columns="3" label="Plain facts">
          <UiFact icon="github" title="MIT license">Read the code and change it.</UiFact>
          <UiFact icon="box" title="Self-hosted">One container image and PostgreSQL.</UiFact>
          <UiFact icon="lock" title="Private">Your answers stay with you.</UiFact>
        </UiFacts>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exhibit"
      label="Exhibit"
      note="A caption beside the real component on a stage. The stage is the main column of the part on it. The pad fills and the status changes once the part carries signal"
      layout="stack"
    >
      <UiSwitch v-model="live">Live</UiSwitch>
      <div class="story story--wide">
        <UiExhibit
          tag="03.5"
          title="Review"
          text="A caption names the part in a line or two."
          :live="live"
          :status="live ? 'Backpressure is due tomorrow.' : 'Pass the Quiz to schedule a Review.'"
          label="Review intervals"
        >
          <UiLeitnerRack :counts="boxes" :current="live ? 0 : undefined" />
        </UiExhibit>
        <UiExhibit
          tag="03.1"
          title="Flush stage"
          text="A board fills the stage edge to edge."
          flush
        >
          <div class="s-grid story__board" />
          <template #note><UiChip>A note slot holds chips or links</UiChip></template>
        </UiExhibit>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-mastery-scale"
      label="Mastery scale"
      note="The five levels as a ladder. The current level of a Topic is marked, and the slot says what earns each level. On a narrow stage the note moves under the name"
      layout="stack"
    >
      <div class="story story--wide">
        <UiMasteryScale :current="2" mark="Backpressure">
          <template #how="{ level }">{{ earned[level] }}</template>
        </UiMasteryScale>
      </div>
      <div class="story story--narrow">
        <UiMasteryScale :current="1" mark="Streams">
          <template #how="{ level }">{{ earned[level] }}</template>
        </UiMasteryScale>
      </div>
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
/* Story parts lay themselves out by the main column of the page they are on. */
.story {
  container: s-main / inline-size;
  min-width: 0;
}
.story--wide {
  display: grid;
  gap: var(--s-8);
}
.story--narrow {
  max-width: 22rem;
}
.story__board {
  height: 8rem;
}
</style>
