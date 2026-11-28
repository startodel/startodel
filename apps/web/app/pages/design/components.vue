<script setup lang="ts">
import type { TableColumn } from "../../components/ui/Table.vue";
import type { QuizResult } from "../../components/ui/Quiz.vue";
import { topicStates } from "../../components/ui/board";
import type { ProgressTopic } from "../../utils/progress-data";
import { specimenProfile } from "../../components/showcase/public-profile";
import { specimenEmailActions } from "../../components/showcase/signin";
import {
  type SampleBlock,
  sampleActivity,
  sampleBoxes,
  sampleCode,
  sampleEdges,
  sampleGrills,
  sampleLesson,
  sampleMasteryCounts,
  sampleMcpUrl,
  useSampleNav,
  sampleNavTracks,
  sampleQuestions,
  sampleReviewQueue,
  sampleReviews,
  sampleTokens,
  sampleTopicLessons,
  sampleBoardTopics,
  sampleTrack,
  sampleTrackRows,
  sampleTracks,
  sampleUser,
  sampleWeek,
  screenPath,
} from "../../components/showcase/sample";
import {
  sampleConnectedApps,
  sampleDescriptionLong,
  sampleDescriptionShort,
  sampleDocument,
  sampleHeatmapEmpty,
  sampleLessonIndex,
  sampleProgress,
  sampleProgressEmpty,
  sampleProgressTopics,
  sampleReinforce,
  sampleSourcesLong,
  sampleStarter,
  sampleTally,
  sampleTallyStrong,
} from "../../components/showcase/sample-specimens";
const sampleNav = useSampleNav();
const indexTag = useIndexTag();
const sampleTopics = sampleBoardTopics(indexTag);
definePageMeta({ middleware: "design" });
useHead({ title: "Design components" });
const sections = [
  { id: "actions", title: "Actions" },
  { id: "forms", title: "Forms" },
  { id: "status", title: "Status" },
  { id: "surfaces", title: "Surfaces" },
  { id: "feedback", title: "Feedback" },
  { id: "navigation", title: "Navigation" },
  { id: "data", title: "Data" },
  { id: "code", title: "Code and copy" },
  { id: "shell", title: "App shell and layouts" },
  { id: "board", title: "Track board" },
  { id: "lesson", title: "Lesson" },
  { id: "grill", title: "Grill and review" },
  { id: "progress", title: "Progress" },
  { id: "account", title: "Account and sign-in" },
  { id: "public", title: "Public pages" },
];
/*
 * A component that is a whole screen has no specimen of its own. It is listed under the section
 * its parts belong to and links to the screen that shows it. The guard test in
 * design-system.test.ts keeps these lists and its own map the same.
 *
 * The lists are separate constants because a template expression on this page reads a script
 * constant whole and never a property of one. With a property read, vue-tsc 3.3 fails the page
 * with "Property 'value' does not exist". The values a specimen needs are picked out below for
 * the same reason.
 */
const shellScreens = [
  {
    screen: "dashboard",
    component: "UiDashboardOverview",
    note: "The Dashboard: the Next Step, the Tracks, the due Reviews and the latest Activity.",
  },
];
const boardScreens = [
  {
    screen: "track",
    component: "UiTrackOverview",
    note: "The Track page: its header and actions, the board and the selected Topic.",
  },
  {
    screen: "track",
    component: "UiTopicOverview",
    note: "A Topic on its own page, for a link that names the Topic alone.",
  },
];
const lessonScreens = [
  {
    screen: "lesson",
    component: "UiLessonReader",
    note: "A Lesson: its header, the column of Blocks with the parts list beside it, and its end.",
  },
];
const reviewScreens = [
  {
    screen: "reviews",
    component: "UiReviewsOverview",
    note: "The Reviews page: what is due, what comes this week and the Review Boxes.",
  },
  {
    screen: "reviews",
    component: "UiPractice",
    note: "A Practice Quiz with its outcome. The page passes the Quiz itself.",
  },
];
const progressScreens = [
  {
    screen: "progress",
    component: "UiProgressOverview",
    note: "The Progress page: the summary, Mastery by level, Tracks and the Topics table.",
  },
];
const accountScreens = [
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
const publicScreens = [
  {
    screen: "landing",
    component: "UiLanding",
    note: "The landing page of a signed-out visitor.",
  },
  {
    screen: "public-profile",
    component: "UiPublicProfile",
    note: "A Public Profile with its activity and Public Tracks.",
  },
  {
    screen: "public-track",
    component: "UiPublicTrack",
    note: "A Public Track with its outline, sources and Forks.",
  },
  {
    screen: "legal",
    component: "UiLegalDocument",
    note: "The Terms of Use and the Publishing rules.",
  },
];
const { push: notify } = useToast();
const text = ref("PostgreSQL");
const oneTimeCode = ref("204");
const noCode = ref("");
const empty = ref("");
const answer = ref(
  "A timer callback is queued as a task once its delay elapses. It runs only after the current task and all microtasks finish.",
);
const grade = ref("senior");
const none = ref<string>();
const grades = [
  { value: "middle", label: "Middle" },
  { value: "senior", label: "Senior" },
  { value: "staff", label: "Staff" },
];
const gradeCards = [
  {
    value: "middle",
    label: "Middle",
    hint: "Three to five years. Knows the stack, not yet its edges.",
  },
  {
    value: "senior",
    label: "Senior",
    hint: "Owns systems. Wants the internals and the trade-offs.",
  },
  { value: "staff", label: "Staff", hint: "Works across teams. Wants breadth and judgment." },
];
const languages = ["TypeScript", "Go", "Rust", "Python", "Kotlin", "Elixir", "C#"];
const language = ref("Go");
const noLanguage = ref<string>();
const agreed = ref(true);
const publicTrack = ref(true);
const goal = ref<string | null>("depth");
const stack = ref<string[]>(["TypeScript", "PostgreSQL"]);
const chips = ref(["TypeScript", "Vue", "PostgreSQL"]);
const tab = ref("lessons");
const segment = ref<"board" | "list">("board");
const page = ref(3);
const modal = ref(false);
const collapsed = ref(true);
const displayDate = useDisplayDate("short");
const progressTopics = sampleProgressTopics(sampleTopics);
const topicCount = progressTopics.length;
const progress = sampleProgress(progressTopics);
const { title: trackTitle, sources: trackSources } = sampleTrack;
const userName = sampleUser.name ?? sampleUser.login;
// The table sorts and pages itself. The page only holds the two models, as UiProgressTopics does.
const sort = ref<{ key: string; dir: "asc" | "desc" } | undefined>({
  key: "nextReview",
  dir: "asc",
});
const tablePage = ref(1);
const tablePerPage = 8;
watch(sort, () => {
  tablePage.value = 1;
});
const columns: TableColumn<ProgressTopic>[] = [
  { key: "ordinal", label: "Ref", sortable: true, width: "4rem" },
  { key: "title", label: "Topic", sortable: true },
  { key: "level", label: "Mastery", sortable: true },
  { key: "read", label: "Lessons", align: "right", sortable: true },
  {
    key: "nextReview",
    label: "Next review",
    align: "right",
    sortable: true,
    sortValue: (row) => (row.nextReview ? Date.parse(row.nextReview) : null),
  },
];
const step = ref("goals");
const steps = [
  { id: "stack", label: "Stack", hint: "What you work with" },
  { id: "goals", label: "Goals", hint: "What you want next" },
  { id: "grade", label: "Grade", hint: "Where you stand" },
];
const hintOpen = ref(true);

const boardTopics = sampleTopics.slice(0, 8);
const boardIds = new Set(boardTopics.map((t) => t.id));
const boardEdges = sampleEdges.filter((e) => boardIds.has(e.from) && boardIds.has(e.to));
const states = topicStates(sampleTopics, sampleEdges);
const selectedTopic = ref<string | undefined>("t04");
// The Topic the Track page shows in its details panel, with its neighbours on the board.
const detailsTopic = sampleTopics.find((t) => t.id === "t04")!;
const detailsState = states.get("t04");
const topicDetails = {
  topic: {
    title: detailsTopic.title,
    slug: detailsTopic.slug,
    summary: "When the event loop runs a timer, and what can delay it.",
  },
  mastery: { level: detailsTopic.level },
  lessons: sampleTopicLessons.map((l) => ({
    id: l.id,
    title: l.title,
    readAt: l.read ? "2026-11-20T10:00:00Z" : null,
  })),
  prerequisites: [{ id: "t02", title: "Event loop phases" }],
  dependents: [{ id: "t06", title: "Streams and backpressure" }],
};
const topicDetailsNew = {
  topic: {
    title: "Profiling in production",
    slug: "node/profiling-production",
    summary: "Find where a running service spends its time.",
  },
  mastery: { level: 0 },
  lessons: [],
  prerequisites: [{ id: "t09", title: "Memory leaks and heap snapshots" }],
  dependents: [],
};
const partOf = (level: number) => sampleTopics.find((t) => t.level === level)!;
const blockedTopic = sampleTopics.find((t) => states.get(t.id) === "blocked")!;
const readyTopic = sampleTopics.find((t) => states.get(t.id) === "ready")!;

function blockOf<K extends SampleBlock["type"]>(type: K) {
  return sampleLesson.blocks.find((b) => b.type === type) as Extract<SampleBlock, { type: K }>;
}
const quiz = blockOf("quiz");
const exercise = blockOf("exercise");
const { title: linkTitle, url: linkUrl, note: linkNote } = blockOf("link");
const linkBlock = { title: linkTitle, url: linkUrl, note: linkNote };
const { title: videoTitle, url: videoUrl, note: videoNote } = blockOf("video");
const videoBlock = { title: videoTitle, url: videoUrl, note: videoNote };
const theoryMarkdown = blockOf("theory").markdown;
const calloutMarkdown = blockOf("callout").markdown;
const quizQuestions = quiz.questions;
const {
  id: exerciseId,
  prompt: exercisePrompt,
  hints: exerciseHints,
  solution: exerciseSolution,
} = exercise;
const grillPrompt = sampleQuestions[10]!.prompt;
// One ReviewItem that is overdue and was practised, and one that is due for the first time.
function reviewCard(at: number, box: number) {
  const { ordinal, title, track, level, due } = sampleReviews[at]!;
  return { title, tag: indexTag("topic", ordinal), track, level, box, due };
}
const reviewOverdue = reviewCard(0, sampleReviews[0]!.box);
const reviewFirst = reviewCard(2, 0);
const boxCounts = sampleBoxes.map((b) => b.count);
const specimenDay = "2026-11-28";
const dueItems = sampleReviewQueue(specimenDay).due;
const activityItems = sampleActivity(specimenDay).slice(0, 4);
const tokenName = ref("");
const tokenRevoking = ref<{ id: string; name: string }>();
const noTokens: typeof sampleTokens = [];
const visibilityOpen = ref(false);
const visibilityAgree = ref(false);
const lessonRead = ref(false);
const quizOpen = ref<(number | undefined)[]>([1]);
const quizDone = ref<(number | undefined)[]>(quiz.questions.map((q, i) => (i ? 0 : q.correct)));
const quizResult: QuizResult = {
  perQuestion: quiz.questions.map((q, i) => quizDone.value[i] === q.correct),
  feedback: quiz.questions.map((q) => ({ correctIndex: q.correct, explanation: q.explanation })),
};
const solution = ref<string>();
const lessons = sampleTopicLessons.map((l, i) => ({
  id: l.id,
  title: l.title,
  blocks: l.blocks,
  minutes: l.minutes,
  read: i < 2,
  to: screenPath("lesson"),
}));

const pads = sampleQuestions.map((q, i) => ({
  id: indexTag("question", i + 1),
  state: i < 9 ? q.verdict : i === 9 ? ("pending" as const) : ("none" as const),
  prompt: q.prompt,
  topic: sampleTopics.find((t) => t.id === q.topic),
}));
const pad = ref(5);
const draft = ref("");
const benchTitle = sampleGrills[0].title;
const grillRows = sampleGrills.slice(0, 2);
const benchAt = ref(10);
const benchDraft = ref("");
const benchState = computed(() => pads[benchAt.value]!.state);
const week = sampleWeek.map((d) => ({
  label: d.day,
  date: String(d.date),
  count: d.count,
  today: d.today,
}));
const forked = ref(false);

const {
  language: trackLanguage,
  options: trackLanguages,
  filtered: tracksShown,
} = useTrackLanguageFilter(() => sampleTracks, false);
const oneLanguageCount = sampleTracks.filter((t) => t.language === "en").length;
const oneLanguage = [
  { value: "*", label: "All languages" },
  { value: "en", label: "EN" },
];
const savedLanguage = ref("en");
function saveLanguage(tag: string) {
  savedLanguage.value = tag;
  notify({ tone: "success", title: "Track language saved", text: tag });
}
const methodsEditing = useTemplateRef<HTMLElement>("methodsEditing");
// UiSignInMethods keeps the editor closed until its first button is pressed and has no prop for it.
onMounted(() => methodsEditing.value?.querySelector("button")?.click());
const connections = ref(sampleConnectedApps);
const disconnected = computed(() => connections.value.length < sampleConnectedApps.length);
const heatmap = specimenProfile.heatmap;
const lessonHeader = {
  title: sampleLesson.title,
  tag: indexTag("lesson", sampleLesson.ordinal),
  topicTitle: sampleLesson.topic.title,
  topicTag: indexTag("topic", sampleLesson.topicOrdinal),
  minutes: sampleLesson.minutes,
  blockCount: sampleLesson.blocks.length,
};
const lessonTopic = sampleLesson.topic.title;
const lessonLevel = sampleLesson.topic.level;
const indexAt = sampleLessonIndex[2]!.id;
const indexStart = sampleLessonIndex.slice(0, 3);
const indexStartAt = sampleLessonIndex[0]!.id;
function disconnect(id?: string) {
  connections.value = id ? connections.value.filter((c) => c.id !== id) : sampleConnectedApps;
}

const token = "stm_4f1c9a7be2d04c6f8a3b5d1e7c9f2a6b";
const prompt =
  "Use the Startodel MCP server. Read my Profile, then create a Track for my goal and write the first Lesson.";
</script>
<template>
  <ShowcaseDocs :sections="sections">
    <header class="intro">
      <p class="s-label intro__kicker">Startodel design system · Components</p>
      <h1 class="s-title intro__title">Components</h1>
      <p class="intro__lead">
        Every primitive in every state. Switch the theme in the bar above. Resize the window: parts
        respond to the space they are given, not to the screen.
      </p>
    </header>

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
      <ShowcaseSpecimen id="specimen-kbd" label="Kbd" note="Keys that act on the current view">
        <span class="s-muted">Choose an option</span><UiKbd>1</UiKbd><UiKbd>2</UiKbd
        ><UiKbd>3</UiKbd>
        <span class="s-muted">Submit</span><UiKbd>Ctrl</UiKbd><UiKbd>Enter</UiKbd>
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="forms" title="Forms" :index="2">
      <template #lead
        >Labels sit above fields. Errors say what happened and how to fix it. Anything the learner
        writes at length is set in the reading face.</template
      >
      <ShowcaseSpecimen
        id="specimen-field-input"
        label="Field and Input"
        note="A Field wires its label, hint and error to the control inside it"
        layout="grid"
      >
        <UiField label="Stack" hint="Languages and tools you use at work.">
          <UiInput v-model="text" />
        </UiField>
        <UiField label="Search topics" optional>
          <UiInput v-model="empty" type="search" icon="search" placeholder="Event loop" />
        </UiField>
        <UiField label="Token name" error="Enter a name so you can tell tokens apart.">
          <UiInput v-model="empty" placeholder="Laptop" />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-input-states" label="Input · states" layout="grid">
        <UiField label="Empty" hint="The placeholder is an example, never the label.">
          <UiInput v-model="empty" placeholder="TypeScript, Go, Rust" />
        </UiField>
        <UiField label="Filled">
          <UiInput v-model="text" />
        </UiField>
        <UiField label="Invalid, filled" error="A Track with this Track Slug already exists.">
          <UiInput model-value="postgres-internals" mono />
        </UiField>
        <UiField label="Read only" hint="Can be selected and copied.">
          <UiInput model-value="https://startodel.ru/mcp" mono readonly />
        </UiField>
        <UiField label="Disabled" hint="Set by GitHub.">
          <UiInput model-value="alice" disabled />
        </UiField>
        <UiField label="Disabled, empty">
          <UiInput model-value="" placeholder="Not available yet" disabled />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-input-sizes" label="Input · sizes" layout="grid">
        <UiField label="Small">
          <UiInput v-model="text" size="sm" icon="search" />
        </UiField>
        <UiField label="Medium">
          <UiInput v-model="text" icon="search" />
        </UiField>
        <UiField label="Large">
          <UiInput v-model="text" size="lg" icon="search" />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-code-input"
        label="Code input"
        note="One field drawn as cells. Paste and autofill work. The last digit emits complete"
        layout="grid"
      >
        <UiField label="Code from the email" hint="Type or paste six digits.">
          <UiCodeInput v-model="oneTimeCode" />
        </UiField>
        <UiField label="Wrong code" error="Incorrect code. Attempts left: 4.">
          <UiCodeInput v-model="noCode" />
        </UiField>
        <UiField label="Disabled">
          <UiCodeInput model-value="2048" disabled />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-input-trailing"
        label="Input · icon and trailing action"
        note="A click on the icon or the padding lands in the field"
        layout="grid"
      >
        <UiField label="Server URL">
          <UiInput model-value="https://startodel.ru/mcp" icon="link" mono readonly>
            <template #trailing>
              <UiButton size="sm" variant="ghost" icon="copy" label="Copy" />
            </template>
          </UiInput>
        </UiField>
        <UiField label="Add a technology" hint="Enter or a comma adds it.">
          <UiTagInput placeholder="Elixir" @add="notify({ title: 'Added ' + $event.join(', ') })" />
        </UiField>
        <UiField label="Filter" error="Nothing matches. Try a shorter word.">
          <UiInput model-value="evnt loop" icon="search">
            <template #trailing>
              <UiButton size="sm" variant="ghost" icon="x" label="Clear" />
            </template>
          </UiInput>
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-field-long"
        label="Field · long label and long error"
        note="Text wraps. The control never moves sideways"
        layout="grid"
      >
        <UiField
          label="The name other people will see on your Public Profile"
          optional
          hint="Up to 60 characters. Shown next to every Public Track you publish, so pick one you are comfortable with."
        >
          <UiInput v-model="text" />
        </UiField>
        <UiField
          label="Track Slug"
          error="Use lowercase Latin letters, digits and hyphens only. The address must start with a letter and be at most 60 characters long."
        >
          <UiInput model-value="Postgres Internals!" mono />
        </UiField>
        <UiField label="Without a note">
          <UiInput v-model="text" />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-form-row"
        label="Form row"
        note="Fields with and without notes share a baseline"
        layout="block"
      >
        <form class="s-form-row" @submit.prevent>
          <UiField label="Token name" hint="For example, the machine it lives on.">
            <UiInput v-model="text" name="token-name" autocomplete="off" />
          </UiField>
          <UiField label="Grade">
            <UiSelect v-model="grade" :options="grades" />
          </UiField>
          <UiButton class="s-form-row__action" variant="primary" icon="plus">Create token</UiButton>
        </form>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-textarea"
        label="Textarea"
        note="Answers are written in Literata"
        layout="grid"
      >
        <UiField label="Your answer" hint="Explain it as you would to a colleague.">
          <UiTextarea v-model="answer" :rows="4" />
        </UiField>
        <UiField label="Empty">
          <UiTextarea v-model="empty" :rows="4" placeholder="Start with the short version." />
        </UiField>
        <UiField label="Invalid" error="Write an answer before you submit.">
          <UiTextarea v-model="empty" :rows="4" />
        </UiField>
        <UiField label="Read only" hint="Submitted answers cannot be edited.">
          <UiTextarea :model-value="answer" :rows="4" readonly />
        </UiField>
        <UiField label="Disabled">
          <UiTextarea :model-value="answer" :rows="4" disabled />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-select"
        label="Select"
        note="Typeahead, arrow keys, Home and End"
        layout="grid"
      >
        <UiField label="Grade" hint="Sets the depth of new Lessons.">
          <UiSelect v-model="grade" :options="grades" />
        </UiField>
        <UiField label="Nothing chosen">
          <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
        </UiField>
        <UiField label="Invalid" error="Choose a grade to continue.">
          <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
        </UiField>
        <UiField label="Disabled">
          <UiSelect v-model="grade" :options="grades" disabled />
        </UiField>
        <UiField label="Small">
          <UiSelect v-model="grade" size="sm" :options="grades" />
        </UiField>
        <UiField label="Large">
          <UiSelect v-model="grade" size="lg" :options="grades" />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-combobox"
        label="Combobox"
        note="Filters as you type"
        layout="grid"
      >
        <UiField label="Main language" hint="Pick one or type to filter.">
          <UiCombobox v-model="language" :options="languages" placeholder="TypeScript" />
        </UiField>
        <UiField label="Invalid" error="Choose a language from the list.">
          <UiCombobox v-model="noLanguage" :options="languages" placeholder="TypeScript" />
        </UiField>
        <UiField label="Disabled">
          <UiCombobox v-model="language" :options="languages" disabled />
        </UiField>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-checkbox-switch" label="Checkbox, Switch" layout="grid">
        <div class="s-stack">
          <UiCheckbox v-model="agreed">I accept the terms for Public Tracks</UiCheckbox>
          <UiCheckbox :model-value="false" invalid>Required and not ticked</UiCheckbox>
          <UiCheckbox :model-value="true" disabled>Ticked and disabled</UiCheckbox>
          <UiCheckbox :model-value="false" disabled>Disabled</UiCheckbox>
        </div>
        <div class="s-stack">
          <UiSwitch v-model="publicTrack">Public Track</UiSwitch>
          <UiSwitch :model-value="false">Show my Public Profile</UiSwitch>
          <UiSwitch :model-value="true" disabled>Disabled, on</UiSwitch>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-radio-group" label="Radio group" layout="grid">
        <UiRadioGroup v-model="grade" label="Grade" :options="grades" />
        <UiRadioGroup v-model="grade" label="Grade" variant="cards" :options="gradeCards" />
        <UiRadioGroup v-model="grade" label="Grade" :options="grades" disabled />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-form-errors"
        label="Form error summary"
        note="Shown above a form after a failed submit. Each line jumps to its field"
        layout="stack"
      >
        <UiFormErrors
          :errors="[
            { field: 'f-summary-name', message: 'Enter a name so you can tell tokens apart.' },
            { field: 'f-summary-grade', message: 'Choose a grade to continue.' },
          ]"
        />
        <div class="s-columns">
          <UiField
            label="Token name"
            for="f-summary-name"
            error="Enter a name so you can tell tokens apart."
          >
            <UiInput v-model="empty" />
          </UiField>
          <UiField label="Grade" for="f-summary-grade" error="Choose a grade to continue.">
            <UiSelect v-model="none" :options="grades" placeholder="Choose a grade" />
          </UiField>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-choice-chips-one" label="Choice chips · one" layout="stack">
        <UiChoiceChips
          v-model="goal"
          legend="Goal"
          name="goal"
          :options="[
            { value: 'depth', label: 'Go deeper in my stack' },
            { value: 'interview', label: 'Prepare for interviews' },
            { value: 'switch', label: 'Move to a new stack' },
          ]"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-choice-chips-many" label="Choice chips · many" layout="stack">
        <UiChoiceChips
          v-model="stack"
          legend="Stack"
          name="stack"
          multiple
          :options="['TypeScript', 'Go', 'Rust', 'PostgreSQL', 'Kubernetes']"
        />
        <UiChoiceChips
          :model-value="['Go']"
          legend="Disabled"
          name="stack-disabled"
          multiple
          disabled
          :options="['TypeScript', 'Go', 'Rust']"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-question"
        label="Question"
        note="One question of a short form, in plain words, with its hint and error"
        layout="grid"
      >
        <UiQuestion title="What do you want to achieve?" hint="Choose one or more.">
          <UiChoiceChips
            v-model="stack"
            legend="What do you want to achieve?"
            hide-legend
            name="question-goals"
            multiple
            :options="['TypeScript', 'PostgreSQL', 'Rust']"
          />
        </UiQuestion>
        <UiQuestion title="How experienced are you?" error="Choose your experience">
          <UiRadioGroup v-model="none" label="Experience" name="question-grade" :options="grades" />
        </UiQuestion>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-questionnaire"
        label="Questionnaire"
        note="The Onboarding Questionnaire as one form. Submit it empty to see what is missing"
        layout="block"
      >
        <UiQuestionnaire @submit="notify({ title: 'Answers saved', tone: 'success' })" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-chip" label="Chip">
        <UiChip
          v-for="chip in chips"
          :key="chip"
          removable
          @remove="chips = chips.filter((c) => c !== chip)"
          >{{ chip }}</UiChip
        >
        <UiChip tone="copper">senior</UiChip>
        <UiChip>read only</UiChip>
        <UiButton
          v-if="chips.length < 3"
          size="sm"
          variant="ghost"
          icon="plus"
          @click="chips = ['TypeScript', 'Vue', 'PostgreSQL']"
          >Reset</UiButton
        >
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="status" title="Status" :index="3">
      <template #lead>Every state has a shape and a word. Colour only repeats them.</template>
      <ShowcaseSpecimen
        id="specimen-mastery"
        label="Mastery · sizes"
        note="Signal strength, 0 to 4"
      >
        <UiMastery v-for="n in 5" :key="n" :level="n - 1" size="sm" show="bars" />
        <span class="gap" />
        <UiMastery v-for="n in 5" :key="n" :level="n - 1" />
        <span class="gap" />
        <UiMastery :level="3" size="lg" show="full" />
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
        <UiBadge tone="copper" pad>ready</UiBadge>
        <UiBadge tone="verdigris" icon="check">passed</UiBadge>
        <UiBadge tone="brass" icon="clock">due today</UiBadge>
        <UiBadge tone="oxide" icon="alert">revoked</UiBadge>
        <UiBadge tone="steel" icon="globe">public</UiBadge>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-badge-variants" label="Badge · variants">
        <UiBadge variant="outline">theory</UiBadge>
        <UiBadge variant="outline" tone="copper">exercise</UiBadge>
        <UiBadge variant="outline" tone="oxide" icon="lock">blocked</UiBadge>
        <UiBadge variant="solid">v0.4</UiBadge>
        <UiBadge variant="solid" tone="copper">new</UiBadge>
        <UiBadge variant="solid" tone="verdigris">complete</UiBadge>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-progress" label="Progress" layout="stack">
        <UiProgress :value="58" label="Track progress" show-value />
        <UiProgress :value="7" :max="15" label="Questions answered" segmented show-value />
        <UiProgress :value="12" :max="12" label="Topics complete" tone="verdigris" show-value />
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
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="surfaces" title="Surfaces" :index="4">
      <template #lead
        >Cards are plates on the board. A live card carries a copper edge and marks the one thing to
        do next.</template
      >
      <ShowcaseSpecimen id="specimen-card-variants" label="Card · variants" layout="grid">
        <UiCard
          ><strong>Default</strong>
          <p class="s-muted">A plate on the board.</p></UiCard
        >
        <UiCard variant="raised"
          ><strong>Raised</strong>
          <p class="s-muted">Lifts above its neighbours.</p></UiCard
        >
        <UiCard variant="sunken"
          ><strong>Sunken</strong>
          <p class="s-muted">A well for read-only content.</p></UiCard
        >
        <UiCard variant="outline"
          ><strong>Outline</strong>
          <p class="s-muted">A slot not filled yet.</p></UiCard
        >
        <UiCard variant="live" tag="Next up"
          ><strong>Live</strong>
          <p class="s-muted">The one thing to do next.</p></UiCard
        >
        <UiCard :tag="indexTag('topic', 3)" :to="{ hash: '#surfaces' }"
          ><strong>Link card</strong>
          <p class="s-muted">The whole plate is the target.</p></UiCard
        >
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-card-header-footer"
        label="Card · header and footer"
        layout="grid"
      >
        <UiCard padding="md">
          <template #header
            ><span class="s-label">{{ indexTag("lesson", 2) }} · Lesson</span
            ><span class="push" /><UiBadge tone="verdigris" icon="check">read</UiBadge></template
          >
          <p class="card-title">How narrowing follows control flow</p>
          <p class="s-muted">7 blocks · 12 min</p>
          <template #footer
            ><UiMastery :level="2" show="full" /><span class="push" /><UiButton
              size="sm"
              icon-right="arrow-right"
              >Open</UiButton
            ></template
          >
        </UiCard>
        <UiCard padding="none">
          <template #header><span class="s-label">Padding none</span></template>
          <UiProgress :value="40" label="Edge to edge" size="sm" />
          <p class="pad s-muted">For lists, tables and media.</p>
        </UiCard>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-section-heading"
        label="Section heading"
        note="A trace that ends in a pad"
        layout="stack"
      >
        <UiSectionHeading title="Lessons" :count="4" />
        <UiSectionHeading title="Prerequisites" :level="3"
          ><UiButton size="sm" variant="ghost" icon="plus">Add</UiButton></UiSectionHeading
        >
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-page-header-system"
        label="Page header · system voice"
        layout="block"
      >
        <UiPageHeader
          title="Reviews"
          kicker="4 due today"
          description="Topics come back on a schedule. A correct answer moves a Topic to a longer interval."
        >
          <template #actions
            ><UiButton variant="primary" icon="play">Start practice</UiButton></template
          >
        </UiPageHeader>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-focus-header"
        label="Focus header"
        note="The head of a page with one job: sign-in, onboarding, consent"
        layout="block"
      >
        <UiFocusHeader
          kicker="Step 2 of 2"
          title="Connect your AI agent"
          lead="Your agent can be Claude, ChatGPT or another AI assistant. It builds the Track and Lessons around your goals."
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-page-header-content"
        label="Page header · content voice"
        note="Titles written for the learner use the reading face"
        layout="block"
      >
        <UiPageHeader
          title="How narrowing follows control flow"
          :kicker="indexTag('topic', 3) + ' · ' + indexTag('lesson', 2) + ' · Lesson'"
          voice="content"
        >
          <template #meta
            ><UiMastery :level="2" show="full" /><UiBadge icon="clock">12 min</UiBadge></template
          >
          <template #actions><UiButton icon="track">Open track</UiButton></template>
        </UiPageHeader>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-page-header-clamped"
        label="Page header · clamped description"
        note="A description written by the learner or an agent is cut at three lines"
        layout="block"
      >
        <UiPageHeader
          :title="trackTitle"
          kicker="Track · 12 Topics"
          voice="content"
          :description="sampleDescriptionLong"
          clamp-description
        >
          <template #actions><UiButton icon="track">Open track</UiButton></template>
        </UiPageHeader>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-clamped-description"
        label="Clamped description"
        note="The control appears only when the text is longer than three lines"
        layout="grid"
      >
        <UiClampedDescription :text="sampleDescriptionShort" />
        <UiClampedDescription :text="sampleDescriptionLong" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-document"
        label="Document"
        note="A formal text. Every second-level heading becomes a numbered section with an anchor"
        layout="block"
      >
        <UiDocument v-bind="sampleDocument">
          <template #tools><UiLanguageSwitcher variant="inline" /></template>
        </UiDocument>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-empty-state" label="Empty state" layout="grid" flush>
        <UiEmptyState title="No tracks yet" icon="track">
          Connect your agent and ask it to build a Track for your goal.
          <template #actions
            ><UiButton variant="primary" icon="plug">Connect an agent</UiButton></template
          >
        </UiEmptyState>
        <UiEmptyState title="Nothing due today" icon="check" compact>
          Your next review is in 3 days.
        </UiEmptyState>
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="feedback" title="Feedback" :index="5">
      <template #lead
        >Notices stay in the page. Toasts confirm an action and leave. A dialog interrupts only for
        a decision that cannot be undone.</template
      >
      <ShowcaseSpecimen id="specimen-notice" label="Notice" layout="stack">
        <UiNotice title="Waiting for your agent"
          >Paste the prompt into your agent. This page updates when the verdicts arrive.</UiNotice
        >
        <UiNotice tone="info" title="This Track is public"
          >Anyone with the link can read its Lessons.</UiNotice
        >
        <UiNotice tone="success" title="Topic complete"
          >Mastery 2 reached. Two Topics are now ready.</UiNotice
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
          ><button type="button" class="plain"><UiMastery :level="2" /></button
        ></UiTooltip>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-popover"
        label="Popover"
        note="Detail that would crowd the page"
      >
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
    </ShowcaseSection>

    <ShowcaseSection id="navigation" title="Navigation" :index="6">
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
          <template #grills
            ><p class="s-muted">Two Grills, the last one 9 strong of 15.</p></template
          >
          <template #history
            ><p class="s-muted">Every change of Mastery, newest first.</p></template
          >
        </UiTabs>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-segmented"
        label="Segmented"
        note="A view switch with no panels"
      >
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
        <UiPagination v-model:page="page" :total="240" :per-page="20" label="Forks" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-breadcrumbs"
        label="Breadcrumbs"
        note="A path, in the system voice"
      >
        <UiBreadcrumbs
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
          <UiStep title="Select “Connect”. Startodel opens: select “Allow”." />
        </UiSteps>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-connect-agent"
        label="Connect an agent"
        note="The MCP URL, the steps of each client and a personal token as the fallback"
        layout="grid"
      >
        <UiConnectAgent
          endpoint="https://startodel.com/mcp"
          prompt="Call get_guide, then build me a Track for understanding internals."
          :next="{ hash: '#navigation' }"
        />
        <UiConnectAgent
          endpoint="https://startodel.com/mcp"
          :connected="{ name: 'Claude' }"
          prompt="Call get_guide, then build me a Track for understanding internals."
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
          :links="[
            { label: 'How it works', to: { hash: '#navigation' } },
            { label: 'Public Tracks', to: { hash: '#navigation' } },
            { label: 'GitHub', href: 'https://github.com/startodel/startodel' },
          ]"
        />
        <UiSiteHeader
          :home="{ hash: '#navigation' }"
          sign-in="#navigation"
          :dashboard="{ hash: '#navigation' }"
          :user="{ name: 'Alice Petrova', login: 'alice' }"
          :links="[{ label: 'Public Tracks', to: { hash: '#navigation' } }]"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-footer" label="Footer" layout="block" flush>
        <UiFooter
          :links="[
            { label: 'Terms of Use', to: { hash: '#navigation' } },
            { label: 'Publishing rules', to: { hash: '#navigation' } },
            { label: 'Source', href: 'https://github.com/startodel/startodel' },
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

    <ShowcaseSection id="data" title="Data" :index="7">
      <ShowcaseSpecimen
        id="specimen-table"
        label="Table · sorting and pages"
        note="A sortable header is a button: Enter or Space sorts, then reverses, then clears. The column in use carries aria-sort. The whole list is sorted before it is cut into pages, and a row without a value stays last in both directions"
        layout="stack"
      >
        <UiTable
          v-model:sort="sort"
          :columns="columns"
          :rows="progressTopics"
          :row-key="(r) => r.id"
          caption="Topics and their next review"
          sort-locale="en"
          :page="tablePage"
          :per-page="tablePerPage"
        >
          <template #cell-ordinal="{ row }"
            ><span class="s-label">{{ indexTag("topic", row.ordinal) }}</span></template
          >
          <template #cell-title="{ row }"><strong>{{ row.title }}</strong></template>
          <template #cell-level="{ row }"><UiMastery :level="row.level" show="full" /></template>
          <template #cell-read="{ row }"
            ><span class="s-num">{{ row.read }} / {{ row.lessons }}</span></template
          >
          <template #cell-nextReview="{ row }">
            <time v-if="row.nextReview" :datetime="row.nextReview">{{
              displayDate(row.nextReview)
            }}</time>
            <span v-else class="s-muted">not scheduled</span>
          </template>
        </UiTable>
        <div class="s-cluster">
          <UiPagination
            v-model:page="tablePage"
            :total="topicCount"
            :per-page="tablePerPage"
            label="Topics"
          />
          <span class="push" />
          <p class="s-mono s-muted" role="status">
            {{ sort ? sort.key + " · " + sort.dir : "not sorted" }} · page {{ tablePage }}
          </p>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-table-empty"
        label="Table · dense and empty"
        layout="block"
        flush
      >
        <UiTable :columns="columns" :rows="[]" :row-key="(r) => r.id" caption="No topics" dense>
          <template #empty>No Topics match this filter.</template>
        </UiTable>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-timeline" label="Timeline" layout="block">
        <ol class="timeline">
          <UiTimelineItem
            kind="Grill verdict"
            title="Node.js runtime internals · 15 questions"
            time="Today, 14:20"
            datetime="2026-11-25T14:20"
            icon="grill"
            tone="copper"
          >
            <span class="verdicts"
              ><UiVerdict verdict="strong" size="sm" /> 9
              <UiVerdict verdict="partial" size="sm" /> 4
              <UiVerdict verdict="weak" size="sm" /> 2</span
            >
          </UiTimelineItem>
          <UiTimelineItem
            kind="Mastery"
            title="Timers and scheduling reached level 2"
            time="Today, 11:02"
            icon="check"
            tone="verdigris"
          >
            <UiMastery :level="2" show="full" />
          </UiTimelineItem>
          <UiTimelineItem
            kind="Review result"
            title="Event loop phases moved to a 35-day review interval"
            time="Yesterday"
            icon="review"
          />
          <UiTimelineItem
            kind="Review result"
            title="Async functions under the hood returned to a 1-day review interval"
            time="22 Nov"
            icon="review"
            tone="oxide"
          />
          <UiTimelineItem
            kind="Lesson read"
            title="When does a timer actually run?"
            time="21 Nov"
          />
        </ol>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-activity-timeline"
        label="Activity timeline"
        note="Dated Activity. Short on the Dashboard, with the result of each entry on Progress"
        layout="grid"
      >
        <UiActivityTimeline :items="activityItems" />
        <UiActivityTimeline :items="activityItems" details />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="code" title="Code and copy" :index="8">
      <template #lead
        >Code is highlighted with the same metals as the interface. Tokens are rendered as text,
        never as markup.</template
      >
      <ShowcaseSpecimen id="specimen-code-block" label="Code block" layout="block">
        <UiCodeBlock :code="sampleCode" language="ts" title="event-loop.ts" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-code-block-plain"
        label="Code block · no title, no line numbers"
        layout="block"
      >
        <UiCodeBlock
          code="pnpm install&#10;pnpm db:migrate&#10;pnpm dev"
          language="bash"
          :line-numbers="false"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-inline"
        label="Inline"
        note="Short text from an agent. Backticks mark code and everything else stays text, markup included"
        layout="stack"
      >
        <p class="s-read">
          <UiInline text="Why does `setTimeout(fn, 0)` run after `Promise.resolve().then(fn)`?" />
        </p>
        <p>
          <UiInline text="A tag such as <b>bold</b> is shown as written, and `<script>` is code." />
        </p>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-copy-field" label="Copy field" layout="stack">
        <UiCopyField label="MCP server URL" value="https://startodel.ru/mcp" />
        <UiCopyField
          label="MCP Token"
          :value="token"
          secret
          hint="Shown once. Store it in your agent’s configuration."
        />
        <UiCopyField label="Prompt for your agent" :value="prompt" multiline />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="shell" title="App shell and layouts" :index="9" :screens="shellScreens">
      <template #lead
        >A rail on wide containers, a tab bar on narrow ones. The rail lists the product’s five
        places, then the learner’s Tracks with their progress. It collapses to icons to give the
        Track board more room. A page with one job drops the navigation and uses the focus
        layout.</template
      >
      <ShowcaseSpecimen
        id="specimen-shell-wide"
        label="Wide · rail open"
        note="On a Track page the rail marks the Track and the bar leads back to the dashboard"
        layout="block"
        flush
      >
        <div class="frame">
          <UiAppShell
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
      <ShowcaseSpecimen
        id="specimen-focus-layout"
        label="Focus layout"
        note="One centred column, the logo and a way out. Sign-in, consent, onboarding"
        surface="grid"
      >
        <div class="frame frame--boxed">
          <UiFocusLayout :home="{ hash: '#shell' }">
            <template #actions><UiLanguageSwitcher /></template>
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

    <ShowcaseSection id="board" title="Track board" :index="10" :screens="boardScreens">
      <template #lead
        >A Track is a board. A Topic is a part, a TopicEdge is a trace, and Mastery is the signal a
        part carries. A Topic is complete at Mastery 2, and blocked while a prerequisite is below
        it.</template
      >
      <ShowcaseSpecimen
        id="specimen-topic-part"
        label="Topic part · states"
        note="Shape and word first, colour second. The last part is off the path of the selected Topic, so it fades"
      >
        <div class="part"><UiTopicPart :topic="partOf(4)" state="complete" readonly /></div>
        <div class="part"><UiTopicPart :topic="partOf(2)" state="complete" readonly /></div>
        <div class="part"><UiTopicPart :topic="readyTopic" state="ready" readonly /></div>
        <div class="part"><UiTopicPart :topic="blockedTopic" state="blocked" readonly /></div>
        <div class="part"><UiTopicPart :topic="partOf(3)" state="complete" selected /></div>
        <div class="part"><UiTopicPart :topic="partOf(1)" state="outline" readonly /></div>
        <div class="part"><UiTopicPart :topic="readyTopic" state="ready" faded readonly /></div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-board"
        label="Track board"
        note="Pan, zoom, select. The minimap appears once part of the board is out of view. A narrow container starts on the list, and the switch brings the board back"
        layout="block"
      >
        <UiTrackBoard
          v-model:selected="selectedTopic"
          :topics="sampleTopics"
          :edges="sampleEdges"
          label="Node.js runtime internals board"
          height="24rem"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-map"
        label="Track map"
        note="A still board rendered on the server, here in outline for a Public Track"
        layout="block"
        surface="grid"
      >
        <UiTrackMap
          :topics="boardTopics"
          :edges="boardEdges"
          label="The first eight Topics of a Public Track"
          :flow="false"
          compact
          outline
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-track-list" label="Track list and legend" layout="stack">
        <UiTrackList
          v-model:selected="selectedTopic"
          :topics="boardTopics"
          :edges="boardEdges"
          label="Topics in study order"
        />
        <UiTrackLegend :topics="sampleTopics" :edges="sampleEdges" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-topic-card" label="Topic card" layout="grid">
        <UiTopicCard
          title="Timers and scheduling"
          :tag="indexTag('topic', 4)"
          slug="node/timers"
          :level="2"
          state="complete"
          :lessons="{ read: 3, total: 3 }"
          due="Review in 2 days"
          :after="[indexTag('topic', 2)]"
        />
        <UiTopicCard
          title="Streams and backpressure"
          :tag="indexTag('topic', 6)"
          :level="0"
          state="ready"
          :lessons="{ read: 0, total: 0 }"
          :after="[indexTag('topic', 2), indexTag('topic', 5)]"
          :to="{ hash: '#board' }"
        />
        <UiTopicCard
          title="Profiling in production"
          :tag="indexTag('topic', 12)"
          :level="0"
          state="blocked"
          :after="[indexTag('topic', 9), indexTag('topic', 11)]"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-topic-details"
        label="Topic details"
        note="On the Track page its neighbours carry their designator and Mastery from the board. On its own page a Topic with no Lessons yet says so"
        layout="stack"
      >
        <div class="state">
          <p class="s-label">On the Track page</p>
          <UiTopicDetails
            :details="topicDetails"
            :board="sampleTopics"
            :selected="detailsTopic"
            :state="detailsState"
          >
            <template #sources><UiTrackSources :sources="trackSources" /></template>
          </UiTopicDetails>
        </div>
        <div class="state">
          <p class="s-label">On its own page, before the first Lesson</p>
          <UiTopicDetails :details="topicDetailsNew" />
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-strip"
        label="Track strip"
        note="One cell per Topic"
        layout="stack"
      >
        <UiTrackStrip
          v-for="t in sampleTracks"
          :key="t.id"
          :title="t.title"
          :levels="t.levels"
          :note="'Updated ' + t.updated"
          :to="{ hash: '#board' }"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-rows"
        label="Track rows"
        note="The Owner's Tracks with their completion and a language filter, as on the Dashboard"
        layout="block"
      >
        <UiTrackRows :tracks="sampleTrackRows" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-visibility"
        label="Track visibility"
        note="The dialog that publishes a Track. The first time it asks to accept the Publishing rules and the Terms of Use"
      >
        <UiButton icon="globe" @click="visibilityOpen = true">Publish the Track</UiButton>
        <UiTrackVisibility
          v-model:open="visibilityOpen"
          v-model:agree="visibilityAgree"
          :published="false"
          @save="visibilityOpen = false"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-filter-heading"
        label="Track filter heading"
        note="The language filter appears once the list holds Tracks in more than one language. A Public Profile keeps it for a single language, so a visitor sees which one"
        layout="stack"
      >
        <UiTrackFilterHeading
          v-model="trackLanguage"
          title="Tracks"
          :count="tracksShown.length"
          :options="trackLanguages"
        />
        <UiTrackStrip
          v-for="t in tracksShown"
          :key="t.id"
          :title="t.title"
          :levels="t.levels"
          :note="t.language.toUpperCase() + ' · updated ' + t.updated"
          :to="{ hash: '#board' }"
        />
        <UiTrackFilterHeading
          model-value="*"
          title="Tracks in one language"
          :count="oneLanguageCount"
          :options="oneLanguage"
        />
        <UiTrackFilterHeading
          model-value="*"
          title="Public Tracks"
          :count="oneLanguageCount"
          :options="oneLanguage"
          show-single
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-language"
        label="Track language"
        note="A badge where the Track is read, an editor where its owner can correct the tag"
      >
        <UiTrackLanguageBadge language="en" />
        <UiTrackLanguageBadge language="ru" />
        <UiTrackLanguageBadge language="pt-BR" />
        <span class="gap" />
        <UiTrackLanguageEditor :language="savedLanguage" :save="saveLanguage" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-sources"
        label="Track sources"
        note="The repository first, then the documents. A long list shows five and offers the rest"
        layout="grid"
      >
        <UiTrackSources :sources="trackSources" />
        <UiTrackSources :sources="sampleSourcesLong" />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="lesson" title="Lesson" :index="11" :screens="lessonScreens">
      <template #lead
        >A Lesson is a column of Blocks. Each of the seven Block types has one renderer. Content
        written by an agent is untrusted: Markdown is escaped, links are HTTP(S) only, and a video
        loads nothing until it is played.</template
      >
      <ShowcaseSpecimen
        id="specimen-lesson-header"
        label="Lesson header"
        note="With the Topic designator inside a Track, and without it on a Public Track"
        layout="stack"
      >
        <UiLessonHeader v-bind="lessonHeader">
          <UiMastery :level="lessonLevel" show="full" />
        </UiLessonHeader>
        <UiLessonHeader
          title="The timers phase"
          :tag="indexTag('lesson', 1)"
          :topic-title="lessonTopic"
          :minutes="1"
          :block-count="1"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-lesson-index"
        label="Lesson index"
        note="The parts list beside the column. It marks the Block in view and the Blocks that are done"
      >
        <div class="aside">
          <UiLessonIndex :blocks="sampleLessonIndex" :current="indexAt" />
        </div>
        <div class="aside">
          <UiLessonIndex :blocks="indexStart" :current="indexStartAt" label="In this preview" />
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-lesson-block"
        label="Lesson block · theory and callout"
        note="The margin names the Block, so a callout inside it drops its own label"
        layout="stack"
        class="lesson-blocks"
      >
        <UiLessonBlock :index="1" :block="blockOf('theory')">
          <UiProse :markdown="theoryMarkdown" />
        </UiLessonBlock>
        <UiLessonBlock :index="3" :block="blockOf('callout')">
          <UiProse :markdown="calloutMarkdown" size="sm" />
        </UiLessonBlock>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-callout" label="Callout · kinds" layout="stack">
        <UiCallout kind="tip"
          ><p>Measure before you tune. The loop is rarely the bottleneck.</p></UiCallout
        >
        <UiCallout kind="gotcha"
          ><p>A zero timeout is not zero. Node.js raises it to 1 ms.</p></UiCallout
        >
        <UiCallout kind="production"
          ><p>Alert on event loop lag at the 99th percentile, not on the mean.</p></UiCallout
        >
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-link-video" label="Link and video" layout="grid">
        <UiResourceLink v-bind="linkBlock" />
        <UiVideoEmbed v-bind="videoBlock" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-quiz-answering"
        label="Quiz · answering"
        note="The correct option arrives with the result, never with the questions"
        layout="block"
      >
        <UiQuiz v-model="quizOpen" name="specimen-open" :questions="quizQuestions" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-quiz-judged"
        label="Quiz · judged"
        note="One right, one wrong"
        layout="block"
      >
        <UiQuiz
          v-model="quizDone"
          name="specimen-done"
          :questions="quizQuestions"
          :result="quizResult"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-quiz-read-only"
        label="Quiz · read only"
        note="A visitor of a Public Track reads the questions. Answering needs a Fork"
        layout="block"
      >
        <UiQuiz name="specimen-read" :questions="quizQuestions" read-only />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-exercise"
        label="Exercise"
        note="Hints open one at a time. The solution is fetched on request"
        layout="block"
      >
        <UiExercise
          lesson-id="design-components"
          :block-id="exerciseId"
          :prompt="exercisePrompt"
          :hints="exerciseHints"
          :solution="solution"
          @reveal="solution = exerciseSolution"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-exercise-read-only"
        label="Exercise · read only"
        note="On a Public Track the task and the hints are shown. The solution stays with the Owner"
        layout="block"
      >
        <UiExercise
          lesson-id="design-components"
          block-id="exercise-read-only"
          :prompt="exercisePrompt"
          :hints="exerciseHints"
          read-only
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-exercise-editor"
        label="Exercise editor"
        note="The editor inside an Exercise. The draft is kept in this browser, and Reset returns the starter code"
        layout="block"
      >
        <UiExerciseEditor
          :starter="sampleStarter"
          language="javascript"
          lesson-id="design-components"
          block-id="editor"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-lesson-list" label="Lesson list" layout="stack">
        <UiLessonList :lessons="lessons" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-lesson-end"
        label="Lesson end"
        note="Mark the Lesson read, then move to the one before or after. Press the button to see it read"
        layout="stack"
      >
        <UiLessonEnd
          :read="lessonRead"
          :previous="{
            label: indexTag('lesson', 1) + ' Tasks and timers',
            to: { hash: '#lesson' },
          }"
          :next="{ label: indexTag('lesson', 3) + ' Microtasks', to: { hash: '#lesson' } }"
          :topic-to="{ hash: '#lesson' }"
          @mark="lessonRead = true"
        />
        <UiLessonEnd failed :topic-to="{ hash: '#lesson' }" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-agent-prompt"
        label="Agent prompt"
        note="How work passes to the learner's own agent"
        layout="grid"
      >
        <UiAgentPrompt :text="prompt" tool="create_track" label="Prompt for your agent" />
        <UiAgentPrompt
          compact
          text="Write the first Lesson for the Topic node/streams-backpressure in Startodel."
          tool="create_lesson"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-next-up"
        label="Next up"
        note="The only live plate on a page"
        layout="stack"
      >
        <UiNextUp
          kind="Continue Lesson"
          title="When does a timer actually run?"
          why="You read four of seven Blocks. The Quiz at the end raises Timers and scheduling to Mastery 2."
        >
          <template #actions>
            <UiButton variant="primary" icon-right="arrow-right">Continue Lesson</UiButton>
          </template>
        </UiNextUp>
        <UiNextUp
          kind="Study"
          title="Streams and backpressure"
          why="Both prerequisites are complete. The Topic has no Lessons yet, so the next step is your agent's."
          prompt="Write the first Lesson for the Topic node/streams-backpressure. Include a Quiz and one Exercise."
          tool="create_lesson"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-first-track"
        label="First Track"
        note="The dashboard of a learner with no Track: before an agent is connected, and after"
        layout="stack"
      >
        <UiFirstTrack :connected="false" :prompt="prompt" :connect-to="screenPath('connect')" />
        <UiFirstTrack connected :prompt="prompt" />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="grill" title="Grill and review" :index="12" :screens="reviewScreens">
      <template #lead
        >A GrillSession is a row of test pads. The learner answers on the page. An external agent
        judges, so an answer waits for its Verdict.</template
      >
      <ShowcaseSpecimen
        id="specimen-grill-strip"
        label="Grill strip"
        note="Arrow keys move between pads"
        layout="stack"
      >
        <UiGrillStrip v-model:current="pad" :questions="pads" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-question"
        label="Grill question and answer"
        layout="block"
      >
        <UiGrillQuestion
          :number="11"
          :total="15"
          :prompt="grillPrompt"
          :topic="{ tag: indexTag('topic', 6), title: 'Streams and backpressure' }"
        >
          <UiGrillAnswer id="sample-answer" v-model="draft" @submit="draft = ''" />
        </UiGrillQuestion>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-answer-states"
        label="Grill answer · sending and not saved"
        note="The box locks while the answer is sent. A failed save keeps the text and says what to do"
        layout="grid"
      >
        <UiGrillAnswer id="sample-answer-busy" :model-value="answer" :rows="4" busy />
        <UiGrillAnswer
          id="sample-answer-error"
          :model-value="answer"
          :rows="4"
          error="Could not save your answer. Check the current question and try again."
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-judgment"
        label="Judgment · awaiting, strong, weak"
        layout="stack"
      >
        <UiGrillJudgment
          answer="Most likely the loop was busy: a long synchronous task or a burst of promise jobs."
          source="ui"
          answered-at="Today, 14:02"
        >
          <UiAgentPrompt
            compact
            text="Judge my open GrillSession in Startodel and record the Verdicts."
            tool="judge_grill_answer"
          />
        </UiGrillJudgment>
        <UiGrillJudgment
          answer="Most likely the loop was busy: a long synchronous task or a burst of promise jobs. Next, a garbage collection pause."
          source="ui"
          answered-at="Today, 14:02"
          verdict="strong"
          feedback="Right order, and you named the mechanism each time."
          judged-at="Today, 14:20"
        />
        <UiGrillJudgment
          answer="The timer is inaccurate."
          source="mcp"
          answered-at="Yesterday, 19:40"
          verdict="weak"
          feedback="That restates the symptom. Name what keeps the loop from reaching the timers phase."
          judged-at="Yesterday, 19:41"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-bench"
        label="Grill bench"
        note="The whole session in one column. The rule above it is --s-bench-measure, 54rem: the bench never grows wider"
        layout="block"
        flush
      >
        <div class="bench">
          <p class="bench__rule s-mono" aria-hidden="true">--s-bench-measure · 54rem</p>
          <UiGrillBench
            v-model:current="benchAt"
            :title="benchTitle"
            status="open"
            :questions="pads"
            :reinforce="sampleReinforce"
            :reviews-to="screenPath('reviews')"
          >
            <UiGrillAnswer
              v-if="benchState === 'none'"
              id="sample-bench-answer"
              v-model="benchDraft"
              @submit="benchDraft = ''"
            />
            <UiGrillJudgment
              v-else
              answer="The loop was busy when the timer expired. Timers only run in the timers phase, so a long synchronous task pushes them back."
              source="ui"
              answered-at="Today, 14:02"
              :verdict="benchState === 'pending' ? undefined : benchState"
              feedback="You named the mechanism. Add one measurement you would take to confirm it in production."
              judged-at="Today, 14:20"
            >
              <UiAgentPrompt
                compact
                text="Judge my open GrillSession in Startodel and record the Verdicts."
                tool="judge_grill_answer"
              />
            </UiGrillJudgment>
          </UiGrillBench>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-row"
        label="Grill row"
        note="One session in the list of Grills: open, then finished"
        layout="block"
      >
        <ul class="s-stack" style="--s-gap: var(--s-3)">
          <UiGrillRow
            v-for="g in grillRows"
            :key="g.id"
            :to="{ hash: '#grill' }"
            :title="g.title"
            :status="g.status"
            :created-at="g.createdAt"
          />
        </ul>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-grill-summary"
        label="Grill summary"
        note="A judged session with Topics to reinforce, and a session with nothing to repeat"
        layout="stack"
      >
        <UiGrillSummary
          :tally="sampleTally"
          :topics="sampleReinforce"
          :reviews-to="screenPath('reviews')"
        />
        <UiGrillSummary
          :tally="sampleTallyStrong"
          :topics="[]"
          :reviews-to="screenPath('reviews')"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-verdict-tally" label="Verdict tally" layout="grid">
        <UiVerdictTally :strong="9" :partial="4" :weak="2" />
        <UiVerdictTally :strong="6" :partial="2" :weak="1" :pending="3" :unanswered="3" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-review-card"
        label="Review card"
        note="Overdue with the last result and the score of the Practice Quiz. Then due for the first time, with the reason an agent gave"
        layout="stack"
      >
        <UiReviewCard v-bind="reviewOverdue" overdue last-result="partial">
          <p>Practice Quiz: 3 of 5 correct</p>
          <template #actions>
            <UiButton variant="primary" icon="quiz">Practice Quiz</UiButton>
            <UiButton variant="ghost">Lessons</UiButton>
          </template>
        </UiReviewCard>
        <UiReviewCard
          v-bind="reviewFirst"
          :last-result="null"
          reason="Two partial answers in the last Grill."
        >
          <template #actions>
            <UiButton variant="primary" icon="quiz">Practice Quiz</UiButton>
            <UiButton variant="ghost">Lessons</UiButton>
          </template>
        </UiReviewCard>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-review-intervals"
        label="Review intervals and the week"
        layout="grid"
      >
        <UiLeitnerRack :counts="boxCounts" :current="1" />
        <UiLeitnerRack :counts="boxCounts" compact />
        <UiWeekStrip :days="week" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-review-result"
        label="Review result"
        note="What a Practice Quiz changed: the Verdict, the Review Box the Topic moved to, the next date and Mastery"
        layout="stack"
      >
        <UiPracticeOutcome
          verdict="partial"
          :correct="3"
          :total="5"
          :box="1"
          due-at="2026-12-01T09:00:00.000Z"
          :mastery="2"
          :boxes="boxCounts"
        />
        <UiPracticeOutcome
          verdict="strong"
          :correct="5"
          :total="5"
          :box="3"
          due-at="2026-12-14T09:00:00.000Z"
          :mastery="2"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-review-schedule"
        label="Review schedule"
        note="The week ahead and the Review Boxes, as on Reviews and compact as on the Dashboard"
        layout="grid"
      >
        <UiReviewSchedule :week="week" :boxes="boxCounts" />
        <UiReviewSchedule :week="week" :boxes="boxCounts" compact />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-due-list"
        label="Due list"
        note="The Reviews that are due, each with its interval and date. A late one says so in brass"
        layout="grid"
      >
        <UiDueList :items="dueItems" :today="specimenDay" :to="{ hash: '#grill' }" />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="progress" title="Progress" :index="13" :screens="progressScreens">
      <template #lead
        >What the learner has studied, in numbers. A Topic counts as complete at Mastery
        2.</template
      >
      <ShowcaseSpecimen
        id="specimen-progress-summary"
        label="Progress summary"
        note="With study behind it, and before the first Lesson"
        layout="stack"
      >
        <div class="state">
          <p class="s-label">With study behind it</p>
          <UiProgressSummary :data="progress" />
        </div>
        <div class="state">
          <p class="s-label">Before the first Lesson</p>
          <UiProgressSummary :data="sampleProgressEmpty" />
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-progress-topics"
        label="Progress topics"
        note="Every header sorts. Eight Topics to a page, and Topics without a review date stay last"
        layout="block"
      >
        <UiProgressTopics :topics="progressTopics" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-progress-topics-empty"
        label="Progress topics · empty"
        layout="block"
      >
        <UiProgressTopics :topics="[]" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen id="specimen-mastery-histogram" label="Mastery histogram" layout="grid">
        <UiMasteryHistogram :counts="sampleMasteryCounts" />
        <UiMasteryHistogram :counts="[0, 0, 0, 0, 0]" label="No Topics yet" />
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="account" title="Account and sign-in" :index="14" :screens="accountScreens">
      <template #lead
        >A learner signs in with a code sent by email or with GitHub. One method always stays, so
        the account cannot be locked out.</template
      >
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
              ><UiSwitch v-model="agreed"
                >Animate current on the Track board</UiSwitch
              ></UiSettingsRow
            >
          </UiSettingsGroup>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-profile-summary"
        label="Profile summary"
        note="Who the Owner is and what the agent knows about them, with the way to the questionnaire"
        layout="block"
      >
        <UiProfileSummary
          name="Alice Petrova"
          login="alice"
          :stack="['TypeScript', 'Node.js', 'PostgreSQL']"
          experience="senior"
          :edit-to="{ hash: '#account' }"
        />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-mcp-tokens"
        label="MCP Tokens"
        note="Create a token, read its secret once, revoke it. Listed, empty and loading"
        layout="stack"
      >
        <UiMcpTokens
          v-model:name="tokenName"
          v-model:revoking="tokenRevoking"
          :tokens="sampleTokens"
          :endpoint="sampleMcpUrl"
        />
        <UiMcpTokens :tokens="noTokens" />
        <UiMcpTokens loading />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-sign-in-methods"
        label="Sign-in methods"
        note="The last method cannot be removed. GitHub can be unlinked only once an email is set"
        layout="grid"
      >
        <div class="state">
          <p class="s-label">Email only</p>
          <UiSignInMethods
            specimen
            :methods="{ email: 'learner@example.org', github: null }"
            :actions="specimenEmailActions"
          />
        </div>
        <div class="state">
          <p class="s-label">GitHub only</p>
          <UiSignInMethods
            specimen
            :methods="{ email: null, github: 'alice' }"
            :actions="specimenEmailActions"
          />
        </div>
        <div class="state">
          <p class="s-label">Both</p>
          <UiSignInMethods
            specimen
            :methods="{ email: 'learner@example.org', github: 'alice' }"
            :actions="specimenEmailActions"
          />
        </div>
        <div ref="methodsEditing" class="state">
          <p class="s-label">Changing the email</p>
          <UiSignInMethods
            specimen
            :methods="{ email: 'learner@example.org', github: 'alice' }"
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
              github-href="#account"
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
              github-href="#account"
            />
          </div>
        </div>
        <div class="state">
          <p class="s-label">GitHub only</p>
          <div><UiSignInPanel github-href="#account" /></div>
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-github-sign-in"
        label="GitHub sign-in"
        note="Starts the GitHub flow and keeps the interface language across the round trip"
      >
        <UiGitHubSignIn href="#account" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-consent-panel"
        label="Consent panel"
        note="What an app asks for before it may act for the learner. An app may not state its name"
        layout="grid"
      >
        <div class="state">
          <p class="s-label">Named app</p>
          <UiConsentPanel name="ChatGPT" host="chatgpt.com" />
        </div>
        <div class="state">
          <p class="s-label">Unnamed app</p>
          <UiConsentPanel :name="null" host="agent.example.org" />
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-connected-apps"
        label="Connected apps"
        note="Apps the learner has allowed, and the list once the last one is disconnected"
        layout="stack"
      >
        <div class="state">
          <p class="s-label">Connected</p>
          <UiConnectedApps :connections="connections" @disconnect="disconnect" />
          <p v-if="disconnected">
            <UiButton size="sm" variant="ghost" icon="plus" @click="disconnect()">Reset</UiButton>
          </p>
        </div>
        <div class="state">
          <p class="s-label">None</p>
          <UiConnectedApps :connections="[]" />
        </div>
      </ShowcaseSpecimen>
    </ShowcaseSection>

    <ShowcaseSection id="public" title="Public pages" :index="15" :screens="publicScreens">
      <template #lead
        >What a visitor sees without signing in: a Public Profile and the Public Tracks on
        it.</template
      >
      <ShowcaseSpecimen
        id="specimen-activity-heatmap"
        label="Activity heatmap"
        note="A year of study by day, in UTC. Arrow keys move between days"
        layout="stack"
      >
        <div class="state">
          <p class="s-label">A year of study</p>
          <UiActivityHeatmap :activity="heatmap" />
        </div>
        <div class="state">
          <p class="s-label">No activity yet</p>
          <UiActivityHeatmap :activity="sampleHeatmapEmpty" />
        </div>
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-forked-from"
        label="Forked from"
        note="Plain text once the source is no longer public"
      >
        <UiForkedFrom login="mkarpov" slug="node-internals" :to="{ hash: '#public' }" />
        <UiForkedFrom login="mkarpov" slug="node-internals" />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-fork-button"
        label="Fork button"
        note="A Public Track can be forked once"
      >
        <UiForkButton
          :count="14 + (forked ? 1 : 0)"
          :forked="forked ? { hash: '#public' } : undefined"
          :count-to="{ hash: '#public' }"
          @fork="forked = true"
        />
        <UiForkButton :count="0" busy />
        <UiForkButton :count="3" disabled />
      </ShowcaseSpecimen>
      <ShowcaseSpecimen
        id="specimen-track-card"
        label="Track card"
        note="Pinned on a Public Profile, and with its Owner in a list of Forks"
        layout="grid"
      >
        <UiTrackCard
          title="Node.js runtime internals"
          :to="{ hash: '#public' }"
          description="From the call stack to production profiling: how Node.js spends time and memory."
          :topics="12"
          pinned
          :lessons="31"
          :forks="14"
          updated="3 days ago"
        />
        <UiTrackCard
          title="Node.js internals for SRE"
          :to="{ hash: '#public' }"
          :owner="{ login: 'lena', name: 'Lena Orlova', to: { hash: '#public' } }"
          :forks="0"
          updated="last week"
        />
      </ShowcaseSpecimen>
    </ShowcaseSection>
  </ShowcaseDocs>
</template>
<style scoped>
.intro {
  display: grid;
  gap: var(--s-3);
}
.intro__kicker {
  color: var(--s-copper);
}
.intro__title {
  font-size: var(--s-text-4xl);
}
.intro__lead {
  max-width: 64ch;
  font-size: var(--s-text-lg);
  color: var(--s-ink-2);
}
.gap {
  width: var(--s-4);
}
.part {
  width: 184px;
  height: 66px;
}
.plain {
  display: inline-flex;
}
.push {
  margin-left: auto;
}
.pad {
  padding: var(--s-4);
}
.card-title {
  font: 500 var(--s-text-xl) / 1.25 var(--s-font-read);
  letter-spacing: -0.01em;
}
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--s-6);
}
.skeleton {
  width: 14rem;
}
.lesson-blocks,
.main {
  container: s-main / inline-size;
}
.frame--site {
  --s-shell-height: 16rem;
}
.frame--site .s-page {
  padding-block: var(--s-8);
}
.timeline {
  list-style: none;
  max-width: 36rem;
}
.verdicts {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
  font: 500 var(--s-text-sm) / 1 var(--s-font-mono);
  font-stretch: 75%;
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
  box-shadow: var(--s-shadow-3);
}
.frame--boxed {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-lg);
  overflow: hidden;
}
/* The top bar answers to the shell it sits in, so its frame stands in for the shell. */
.frame--bar {
  container: s-shell / inline-size;
}
.aside {
  width: 15rem;
  max-width: 100%;
  align-self: start;
}
.state {
  display: grid;
  gap: var(--s-3);
  align-content: start;
  min-width: 0;
}
.bench {
  container: s-main / inline-size;
  display: grid;
  gap: var(--s-5);
  padding: var(--s-6);
}
.bench__rule {
  width: 100%;
  max-width: var(--s-bench-measure);
  margin-inline: auto;
  padding-bottom: var(--s-2);
  border-bottom: 2px solid var(--s-copper-fill);
  background: repeating-linear-gradient(
      to right,
      var(--s-line-strong) 0 1px,
      transparent 1px var(--s-4)
    )
    bottom / 100% var(--s-1) no-repeat;
  font-size: var(--s-text-xs);
  color: var(--s-ink-3);
}
</style>
