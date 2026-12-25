import type { AuthorPhase } from "./author-phases";
import type { GuideMode, ToolProfile } from "./capabilities";
import { guide, instructions, sections } from "./guide";
import type { UserData } from "./register";

// These chapters can be served in full without recommending another workflow.
// Mixed chapters use their introduction. A new chapter needs explicit review.
const study = ["user-workflow", "grill-session", "review-loop"];
const writing = [
  "build-track-technology",
  "build-track-from-repo",
  "content-audit",
  "rebuild-track",
  "references/editorial-standard",
  "references/exercise-quality",
  "references/flagship-standard",
  "references/lesson-design",
  "references/roadmap-skeleton",
  "references/reference-topic",
  "references/stream-roles-beginner",
  "references/teaching-plan",
  "references/teaching-review",
];
const operator = {
  id: "operator",
  title: "Platform Owner reports",
  uri: "startodel://guide/operator",
  order: 0,
  body: "Start with get_platform_overview for aggregate counts. Platform Owner activity is excluded by default. Choose the report that matches the question.",
};

export function guideFor(profile: ToolProfile) {
  if (profile.full) return { sections, instructions };
  const { modes } = profile;
  const whole = new Set<string>();
  const brief = new Set<string>();
  if (modes.includes("learn")) {
    study.forEach((id) => whole.add(id));
    brief.add("agent-workflow");
  }
  if (modes.includes("author")) {
    writing.forEach((id) => whole.add(id));
    brief.add("lessons-and-blocks");
  }
  if (modes.includes("boards")) {
    brief.add("boards");
    whole.add("references/board-operations");
  }
  const available = sections
    .filter((s) => whole.has(s.id) || brief.has(s.id))
    .map((s) => (brief.has(s.id) ? { ...s, body: s.body.split("\n\n")[1]! } : s));
  if (modes.includes("platform")) available.push(operator);
  const review = modes.includes("learn")
    ? " Learn mode can create missing level-1 ReviewItems due now."
    : "";
  const author = modes.includes("author")
    ? " For author work use mode author and choose a phase. Pass each needed guideSections id as name with its heading to read_guide. Omit phase for full status."
    : "";
  const boards = modes.includes("boards")
    ? ' For Boards use read_guide with name "boards" directly.'
    : "";
  return {
    sections: available,
    instructions: `Available get_guide modes are ${modes.join(", ")}. The default is ${modes[0]}.${review}${author}${boards} Use read_guide to list available guidance.`,
  };
}

export async function getGuide(
  data: UserData,
  profile: ToolProfile,
  available: typeof sections,
  contractVersion: string,
  track: string | undefined,
  mode: GuideMode = profile.modes[0]!,
  phase?: AuthorPhase,
) {
  // Guard before even resolving a Track. Learning state can seed ReviewItems.
  if (!profile.modes.includes(mode)) throw new RangeError("Unavailable guide mode");
  if (phase && mode !== "author") throw new RangeError("A phase requires author mode.");
  if (mode === "boards" || mode === "platform") {
    if (track !== undefined) throw new RangeError("This mode does not accept a Track");
    const boards = mode === "boards";
    const id = boards ? "boards" : "operator";
    const chapter = available.find((s) => s.id === id)!;
    const tools = boards ? ["list_boards", "get_board", "create_board"] : ["get_platform_overview"];
    return {
      contractVersion,
      nextSteps: [{ id, title: chapter.title, why: chapter.body, tools }],
      guideSections: [chapter],
    };
  }
  const result = await guide(
    data,
    contractVersion,
    track,
    mode,
    profile.modes.includes("author"),
    phase && { phase, available },
  );
  if (!result || profile.full || phase) return result;
  return {
    ...result,
    nextSteps: result.nextSteps.map((step) => ({
      ...step,
      tools: step.tools.filter(profile.allows),
    })),
    guideSections: available.filter((s) => result.guideSections.some(({ id }) => s.id === id)),
  };
}
