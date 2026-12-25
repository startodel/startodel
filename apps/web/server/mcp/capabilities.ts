// Canonical order for unions and the default guide mode. Only server code selects a profile.
const capabilities = ["learner", "author", "boards", "platform"] as const;
export type Capability = (typeof capabilities)[number];
export type GuideMode = Exclude<Capability, "learner"> | "learn";
type Group = Capability | "common" | "learning" | "feedback";

// Each registration must use a literal from this manifest. Registration order stays
// with the Tool definitions so the existing catalog keeps its wire order.
export const toolGroups = {
  get_guide: "common",
  read_guide: "common",
  report_friction: "feedback",

  get_profile: "learning",
  list_tracks: "learning",
  get_track: "learning",
  list_topics: "learning",
  get_topic: "learning",
  get_track_graph: "learning",
  get_lesson: "learning",
  list_lessons: "learning",
  search_track_content: "learning",

  update_profile: "learner",
  request_track_reset: "learner",
  get_progress: "learner",
  set_mastery: "learner",
  record_quiz_result: "learner",
  mark_lesson_read: "learner",
  list_due_reviews: "learner",
  record_review_result: "learner",
  start_grill: "learner",
  update_grill: "learner",
  get_grill_candidates: "learner",
  add_grill_questions: "learner",
  get_grill: "learner",
  list_grills: "learner",
  submit_grill_answer: "learner",
  judge_grill_answer: "learner",
  finish_grill: "learner",
  read_track_exercise: "learner",
  list_exercise_attempts: "learner",
  get_next_exercise_hint: "learner",
  reveal_exercise_solution: "learner",
  submit_exercise_attempt: "learner",
  assess_exercise_attempt: "learner",

  get_track_analytics: "author",
  create_track: "author",
  update_track: "author",
  delete_track: "author",
  set_track_visibility: "author",
  issue_invite_codes: "author",
  list_invite_codes: "author",
  revoke_invite_code: "author",
  start_audit_run: "author",
  record_block_audits: "author",
  record_subject_audits: "author",
  record_lesson_rubrics: "author",
  check_teaching_plan: "author",
  list_track_probes: "author",
  record_probe_validity: "author",
  get_probe_validity: "author",
  get_probe_packet: "author",
  retract_probe_isolation: "author",
  record_probe_evidence: "author",
  get_probe_evidence: "author",
  finish_audit_run: "author",
  get_track_audit: "author",
  list_audit_runs: "author",
  list_flags: "author",
  resolve_flag: "author",
  upsert_topics: "author",
  update_topic: "author",
  delete_topic: "author",
  add_edges: "author",
  remove_edge: "author",
  attach_topics_to_track: "author",
  detach_topic_from_track: "author",
  create_track_exercise: "author",
  update_track_exercise: "author",
  delete_track_exercise: "author",
  list_track_exercises: "author",
  get_track_exercise: "author",
  validate_exercise: "author",
  start_track_verification: "author",
  get_track_verification: "author",
  cancel_track_verification: "author",
  get_track_scorecard: "author",
  check_track: "author",
  get_translation_status: "author",
  create_lesson: "author",
  move_lesson: "author",
  delete_lesson: "author",
  update_lesson: "author",
  get_lesson_review_view: "author",
  get_track_content: "author",
  update_lesson_block: "author",
  insert_lesson_block: "author",
  delete_lesson_block: "author",
  edit_lesson_blocks: "author",
  move_lesson_block: "author",

  create_board: "boards",
  get_board: "boards",
  apply_board_ops: "boards",
  list_boards: "boards",
  rename_board: "boards",
  get_board_review: "boards",
  record_board_review: "boards",
  compact_board: "boards",

  get_mcp_diagnostics: "platform",
  get_platform_overview: "platform",
  get_signup_funnel: "platform",
  get_traffic: "platform",
  get_acquisition_funnel: "platform",
  get_growth: "platform",
  get_content_health: "platform",
  get_learning_outcomes: "platform",
  get_learner_study: "platform",
} as const satisfies Record<string, Group>;
export type ToolName = keyof typeof toolGroups;

export function toolProfile(
  requested: readonly Capability[] | undefined,
  platformOwner: boolean,
  diagnostics = false,
  canReport = diagnostics,
) {
  if (requested?.some((name) => !capabilities.includes(name)))
    throw new RangeError("Unknown MCP capability");
  const enabled = capabilities.filter(
    (name) =>
      (name !== "platform" || platformOwner) &&
      (requested === undefined || requested.includes(name)),
  );
  if (!enabled.length) throw new RangeError("No available MCP capability");
  const report = diagnostics && enabled.includes("platform");
  const learner = enabled.includes("learner");
  const author = enabled.includes("author");
  const groups = new Set<Group>([...enabled, "common"]);
  if (learner || author) groups.add("learning");
  if (diagnostics && canReport && enabled.some((name) => name !== "platform"))
    groups.add("feedback");
  const full = learner && author && enabled.includes("boards");
  const modes: GuideMode[] = full
    ? ["learn", "author"]
    : enabled.map((name) => (name === "learner" ? "learn" : name));
  return {
    key:
      enabled.join(",") +
      (report ? ":diagnostics" : "") +
      (groups.has("feedback") ? ":feedback" : ""),
    full,
    modes,
    allows: (name: string | undefined): name is ToolName =>
      name !== undefined &&
      (name !== "get_mcp_diagnostics" || report) &&
      Object.hasOwn(toolGroups, name) &&
      groups.has(toolGroups[name as ToolName]),
  };
}
export type ToolProfile = ReturnType<typeof toolProfile>;

// Shared reads keep their input/output schemas, but their default descriptions
// sometimes recommend a Tool from the other workflow.
export function toolDescription(profile: ToolProfile, name: ToolName, description: string) {
  if (!profile.allows("create_lesson")) {
    if (name === "get_lesson")
      return "Read a Lesson by lessonId or id, including Terms, ordered Blocks and Question Variants. Pass language for a Translation. Owner reads can contain answers.";
    if (name === "search_track_content")
      return "Search a Track you own or study, including Quiz answers. Pass track or trackId and query. Use nextCursor as cursor to continue.";
  }
  if (name === "get_track_graph" && !profile.allows("read_track_exercise"))
    return "Read a Track by track (slug or UUID) or trackId (UUID). Returns Topics in order, prerequisites, Lesson counts and Exercise summaries. Pass language for a Translation.";
  return description;
}
