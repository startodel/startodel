/** The mock screens of the showcase. Each one is built only from design system components. */
export interface ScreenInfo {
  id: string;
  title: string;
  group: "Public" | "Getting started" | "Learning" | "Account";
  /** What the screen shows, in one line. */
  note: string;
  /** The real route this screen stands in for. */
  route: string;
  states?: { id: string; label: string }[];
}
const screens: ScreenInfo[] = [
  {
    id: "track-reset",
    title: "Start a Track again",
    group: "Account",
    route: "/reset-track",
    note: "Review the exact scope of a reset before confirming it.",
  },
  {
    id: "analytics",
    title: "Author Analytics",
    group: "Learning",
    route: "/tracks/:slug/analytics",
    note: "Learners studying a Track, with progress and answers.",
    states: [
      { id: "overview", label: "Overview" },
      { id: "learner", label: "Learner" },
    ],
  },
  {
    id: "consent",
    title: "Connect an app",
    group: "Account",
    route: "/consent",
    note: "Approve or deny an app’s request to access learning data.",
  },
  {
    id: "signin",
    title: "Sign in",
    group: "Getting started",
    route: "/signin",
    note: "Email, Google and GitHub sign-in, including the code step, the link page and email delivery failures.",
    states: [
      { id: "email", label: "Email and GitHub" },
      { id: "code", label: "Code" },
      { id: "wrong", label: "Wrong code" },
      { id: "locked", label: "Code locked" },
      { id: "limited", label: "Rate limit" },
      { id: "unavailable", label: "Email unavailable" },
      { id: "verifying", label: "Link check" },
      { id: "expired", label: "Expired link" },
    ],
  },
  {
    id: "landing",
    title: "Landing",
    group: "Public",
    route: "/",
    note: "Choose a subject and follow one Topic from its Track Graph through a Lesson, Quiz and Review.",
    states: [
      { id: "visitor", label: "Visitor" },
      { id: "error", label: "Sign-in failed" },
      { id: "unavailable", label: "Public Track and count unavailable" },
    ],
  },
  {
    id: "story",
    title: "Product case study",
    group: "Public",
    route: "/story",
    note: "Nick Kosarev’s account of building Startodel, with agent setup, a code review from issue #285, a learner’s Review and the Invite Gate.",
  },
  {
    id: "public-track",
    title: "Public Track",
    group: "Public",
    route: "/t/:slug",
    note: "A Public Track with its board, start action and Visible Languages.",
    states: [
      { id: "visitor", label: "Guest" },
      { id: "learner", label: "Signed-in learner" },
      { id: "started", label: "Returning learner" },
      { id: "owner", label: "Owner" },
      { id: "stale", label: "Translation out of date" },
    ],
  },
  {
    id: "public-profile",
    title: "Public Profile",
    group: "Public",
    route: "/u/:login",
    note: "A learner's login, name and Public Tracks.",
  },
  {
    id: "legal",
    title: "Legal page",
    group: "Public",
    route: "/terms, /privacy, /rules",
    note: "The layout of the Terms of Use and the Publishing rules.",
  },
  {
    id: "overlay",
    title: "Stream overlay",
    group: "Public",
    route: "/overlay",
    note: "A 1920×1080 plate for a stream: the pitch, the current goal and Done, Now, Next.",
  },
  {
    id: "onboarding",
    title: "Onboarding",
    group: "Getting started",
    route: "/onboarding",
    note: "The Onboarding Questionnaire as one form: goals, what the learner knows and their grade.",
    states: [
      { id: "empty", label: "Empty" },
      { id: "filled", label: "Filled" },
      { id: "start-track", label: "Start Track" },
      { id: "errors", label: "Errors" },
      { id: "edit", label: "Editing from Settings" },
    ],
  },
  {
    id: "connect",
    title: "Connect an agent",
    group: "Getting started",
    route: "/onboarding/connect, /settings/connect",
    note: "The client picker, the steps for ChatGPT, Claude, Grok Bot or another agent, and a connected list that can add another.",
    states: [
      { id: "chatgpt", label: "ChatGPT" },
      { id: "claude", label: "Claude" },
      { id: "grok", label: "Grok Bot" },
      { id: "other", label: "Other agent" },
      { id: "connected", label: "Connected" },
      { id: "another", label: "Connect another" },
      { id: "settings", label: "From Settings" },
      { id: "settings-created", label: "Personal token created" },
      { id: "settings-connected", label: "New connection from Settings" },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    group: "Learning",
    route: "/dashboard",
    note: "The Next Step, the Tracks and what is due.",
    states: [
      { id: "active", label: "Active" },
      { id: "review", label: "Review in the active Track" },
      { id: "author", label: "Waiting for a Lesson" },
      { id: "clear", label: "Study with no Reviews due" },
      { id: "empty", label: "Connect" },
      { id: "waiting", label: "Waiting for first Track" },
      { id: "loading", label: "Loading" },
    ],
  },
  {
    id: "track",
    title: "Track",
    group: "Learning",
    route: "/tracks/:slug",
    note: "The Track board with the selected Topic under it, the visibility dialog, the Reading Language and a Topic on its own page.",
    states: [
      { id: "board", label: "Board" },
      { id: "audit", label: "Content Audit" },
      { id: "codes", label: "Invite Codes" },
      { id: "finished", label: "Track finished" },
      { id: "awaiting", label: "Awaiting author" },
      { id: "languages", label: "Reading language" },
      { id: "publish", label: "Publish dialog" },
      { id: "topic", label: "Topic page" },
    ],
  },
  {
    id: "lesson",
    title: "Lesson",
    group: "Learning",
    route: "/lessons/:id",
    note: "A Lesson with all nine Block types, for its Owner and as a Public Lesson, including translation banners.",
    states: [
      { id: "reading", label: "Reading" },
      { id: "untranslated", label: "Not translated" },
      { id: "stale", label: "Stale translation" },
      { id: "answered", label: "Quiz judged" },
      { id: "blocked", label: "Soft lock" },
      { id: "public", label: "Public Lesson" },
    ],
  },
  {
    id: "grill",
    title: "Grill",
    group: "Learning",
    route: "/grills/:id",
    note: "A GrillSession on the bench: answer, wait for the Verdict, read the judgment, see the summary.",
    states: [
      { id: "answer", label: "Answering" },
      { id: "waiting", label: "Awaiting verdict" },
      { id: "judged", label: "Judged" },
      { id: "summary", label: "Summary" },
      { id: "sessions", label: "All sessions" },
    ],
  },
  {
    id: "reviews",
    title: "Reviews",
    group: "Learning",
    route: "/reviews",
    note: "Due ReviewItems, review intervals and a Practice Quiz.",
    states: [
      { id: "due", label: "Due" },
      { id: "practice", label: "Practice Quiz" },
      { id: "result", label: "Result" },
      { id: "author", label: "Waiting for a Lesson" },
      { id: "clear", label: "Up to date" },
    ],
  },
  {
    id: "progress",
    title: "Progress",
    group: "Learning",
    route: "/progress",
    note: "Mastery across every Track and the latest Activity.",
  },
  {
    id: "settings",
    title: "Settings",
    group: "Account",
    route: "/settings",
    note: "Connections, Sign-in Methods, Profile, Public Profile, language and theme.",
    states: [
      { id: "connections", label: "Connections" },
      { id: "revoke", label: "Revoke dialog" },
      { id: "disconnected", label: "No Connections" },
      { id: "loading", label: "Loading connections" },
    ],
  },
];

export function useShowcaseScreens() {
  const { t } = useI18n();
  return computed<ScreenInfo[]>(() => [
    ...screens,
    {
      id: "flags",
      title: t("comments.inbox"),
      group: "Learning",
      route: "/flags",
      note: t("showcase.flags.screen"),
      states: [
        { id: "open", label: t("comments.filterOpen") },
        { id: "all", label: t("comments.filterAll") },
        { id: "empty", label: t("comments.none") },
      ],
    },
  ]);
}
