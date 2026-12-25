import { z } from "zod";
import type { ToolName } from "./capabilities";

export const AuthorPhase = z.enum([
  "plan",
  "repository",
  "draft",
  "edit",
  "check",
  "review",
  "publish",
]);
export type AuthorPhase = z.infer<typeof AuthorPhase>;

type Decision = {
  title: string;
  why: string;
  tools: ToolName[];
  reading: [id: string, heading?: string][];
};

const decisions: Record<AuthorPhase, Decision> = {
  plan: {
    title: "What should the learner be able to decide or do?",
    why: "Name the audience, their starting knowledge and the final task. Work backwards from a contrasting pair of cases. Map each objective to its prerequisites, evidence and next use. Reuse relevant Topics. Save the roadmap in prerequisite order, then draft Lessons for every Topic.",
    tools: [
      "list_topics",
      "get_track_graph",
      "upsert_topics",
      "add_edges",
      "attach_topics_to_track",
    ],
    reading: [
      ["build-track-technology", "Plan the learning sequence"],
      ["references/teaching-plan", "Solve the problem before outlining the explanation"],
    ],
  },
  repository: {
    title: "Which pinned behavior does this task depend on?",
    why: "Resolve the release or branch to a commit. Trace one public entry point through its implementation to a test. Save permalinks in Track Sources and distinguish the public guarantee from implementation details. If you cannot verify the revision, get the source before relying on it.",
    tools: ["get_track", "update_track"],
    reading: [
      ["build-track-from-repo"],
      ["references/editorial-standard", "Check a claim against a source"],
    ],
  },
  draft: {
    title: "What will the learner infer from this Lesson?",
    why: "Read the Topic and prior teaching for this audience. Solve contrasting cases for one observable outcome. Follow teaching-plan and run check_teaching_plan before drafting. Explain why the evidence matters in connected prose, then change one condition and ask for a reason. Recheck the saved reading against the plan.",
    tools: [
      "get_topic",
      "list_lessons",
      "check_teaching_plan",
      "create_lesson",
      "get_lesson_review_view",
    ],
    reading: [
      ["references/teaching-plan", "Solve the problem before outlining the explanation"],
      ["references/teaching-plan", "Check the proposed order"],
      ["lessons-and-blocks", "Draft and check the Lesson"],
    ],
  },
  edit: {
    title: "Which part of the selected Lesson needs to change?",
    why: "Read the Lesson and its revision. For teaching changes, trace the first unsupported inference and its next use, then follow teaching-plan and run check_teaching_plan before revising. Preserve unrelated Blocks, ids and Terms. Preview the smallest edit with dryRun, save with the same expectedRevision and verify the saved reading. If a Translation changes too, preview and save both versions together with update_lesson.",
    tools: [
      "get_lesson",
      "check_teaching_plan",
      "update_lesson_block",
      "edit_lesson_blocks",
      "update_lesson",
      "get_lesson_review_view",
      "get_translation_status",
    ],
    reading: [
      ["lessons-and-blocks", "Edit one Block"],
      ["lessons-and-blocks", "Edit several Blocks"],
      ["lessons-and-blocks", "Lesson Terms"],
      ["lessons-and-blocks", "Translations"],
      ["references/teaching-plan", "Write from the entry and check the saved result"],
    ],
  },
  check: {
    title: "Which technical findings still need attention?",
    why: "Run check_track. Fix errors and review warnings in context. While outputChecks.pending remains, honor retryAfterSeconds and pass outputChecks.nextCursor as outputCursor. Validate each Track Exercise separately. A passing technical report cannot establish what the learner understood.",
    tools: ["check_track", "validate_exercise"],
    reading: [["build-track-technology", "Read the Track checks"]],
  },
  review: {
    title: "Where does the reading first ask for a step it has not taught?",
    why: "Read the saved sequence as the learner before grading. Follow teaching-review across Topic boundaries. Trace each objective to prior knowledge, visible evidence and a changed case. Resume all probe and evidence pages even with green audits. For new probes check isolation and challenge before dispatch, freeze before judging and retest repairs. Report limits on coverage.",
    tools: ["get_track_content", "get_track_audit", "list_track_probes", "get_probe_evidence"],
    reading: [
      ["references/teaching-review", "Work backwards, then read forwards"],
      ["references/teaching-review", "Resume without selecting favorable evidence"],
      ["references/teaching-review", "Check the dispatch path before using a case"],
      ["references/teaching-review", "Test the vulnerable inference"],
      ["content-audit", "Verify and record the original"],
    ],
  },
  publish: {
    title: "Has the owner requested this visibility and met its requirements?",
    why: "Change visibility only on explicit request. Check the saved Track again and fix every error. Review warnings. Public and invite both require current Terms Acceptance in the app. Invite also needs a Lesson and green audits on every current Lesson Block and Track Exercise. Visibility checks do not verify Expected Output.",
    tools: ["get_track", "check_track", "get_track_audit", "set_track_visibility"],
    reading: [
      ["build-track-technology", "Read the Track checks"],
      ["content-audit", "Check what is current"],
    ],
  },
};

export function authorDecision(phase: AuthorPhase, trackId?: string): Decision {
  if (trackId) return decisions[phase];
  if (phase === "plan" || phase === "repository") {
    const decision = decisions[phase];
    return {
      ...decision,
      tools:
        phase === "plan"
          ? [
              "get_profile",
              "list_topics",
              "create_track",
              "upsert_topics",
              "add_edges",
              "attach_topics_to_track",
            ]
          : ["get_profile", "create_track"],
    };
  }
  return {
    title: "Choose a Track you own",
    why: "Find the Track with enrolled false. Repeat this author phase with its slug or UUID in track.",
    tools: ["list_tracks"],
    reading: [],
  };
}
