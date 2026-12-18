import { TrackExerciseInput, TrackExerciseEdit } from "@startodel/core";
import { z } from "zod";
import { expectedRevision, id, type Register, type UserData } from "./register";

export function registerTrackExercises(register: Register, data: UserData) {
  function summary<T extends NonNullable<Awaited<ReturnType<UserData["createTrackExercise"]>>>>({
    body,
    translations: _private,
    ...row
  }: T) {
    return { ...row, title: body.title, goal: body.statement.goal };
  }

  register(
    "create_track_exercise",
    "Create a Track Exercise on your original Track. Use Track Exercises for new practice. Supply the Exercise v2 body with type exercise and no Block id. For a short answer, use answer with mode text and acceptedAnswers, or number with value and tolerance. For a sequence use order with 3 to 10 items ({id, text}) in correct order. Optional translation takes language and exercise; translate every item by id in any order. For a written explanation, use explain with a rubric. For programming tasks, write and fix need executable Checks and predict asks for program output. Supply one or more distinct Lesson ids in unlockedBy. All must belong to this Track. relatedLessons defaults to unlockedBy. Omit position to append or supply a zero-based position. A position other than the end increments revision on every shifted sibling. Reread list_track_exercises or get_track_exercise before updating those siblings so expectedRevision stays fresh. Returns a summary. Call validate_exercise with the returned id as exerciseId. See read_guide with name lessons-and-blocks.",
    TrackExerciseInput.extend({ trackId: id }),
    async ({ trackId, ...input }) => {
      const row = await data.createTrackExercise(trackId, input);
      if (row) return summary(row);
    },
  );
  register(
    "update_track_exercise",
    "Update your original Track Exercise by exerciseId. Pass expectedRevision from get_track_exercise. Replace the whole v2 body, either Lesson list or the zero-based position. Omitted fields stay unchanged. Omit the full key to keep it on the same Step id and mode (or the same single task); replace acceptedAnswers or both value and tolerance together. For an order Step edit items by id in any sequence to retain the key. Send correctOrder with all item ids in the desired order to replace it, add or remove items, or introduce a new order Step. Optional translation takes language and exercise; send it with body edits to keep it current. Changing position increments revision on every shifted sibling. Reread list_track_exercises or get_track_exercise before updating those siblings so expectedRevision stays fresh. Returns a summary. Call validate_exercise after changing the body.",
    TrackExerciseInput.partial()
      .extend({ exerciseId: id, expectedRevision, body: TrackExerciseEdit.optional() })
      .refine(
        ({ body, unlockedBy, relatedLessons, position, translation }) =>
          body || translation || unlockedBy || relatedLessons || position !== undefined,
        "Supply a body, Translation, Lesson links or position",
      ),
    async ({ exerciseId, expectedRevision, ...patch }) => {
      const row = await data.updateTrackExercise(exerciseId, patch, expectedRevision);
      if (row) return summary(row);
    },
  );
  register(
    "delete_track_exercise",
    "Permanently delete one Exercise on your original Track by exerciseId. With no Attempts this deletes immediately, including any outcomes. Otherwise the first call reports how many distinct learners started and solved it (including solved with help). Only after the Owner confirms losing all Attempts and outcomes for this Exercise, repeat with confirmDeleteAttempts: true and the current expectedRevision from get_track_exercise. The flag defaults to false. A stale revision always fails. Later Exercises move up one position and each shifted sibling's revision increments. Reread list_track_exercises or get_track_exercise before updating those siblings so expectedRevision stays fresh. Returns exerciseId, trackId, title, former position, deletedAttempts and deletedOutcomes (row counts).",
    z.strictObject({
      exerciseId: id,
      expectedRevision,
      confirmDeleteAttempts: z.boolean().optional(),
    }),
    ({ exerciseId, ...options }) => data.deleteTrackExercise(exerciseId, options),
    { readOnlyHint: false, destructiveHint: true },
  );
  register(
    "list_track_exercises",
    "List Exercise summaries in position order for your original Track, including Lesson links, revisions, learner version hashes, auditHash (opaque server-keyed digest of the stored body) and audit levels.",
    z.strictObject({ trackId: id }),
    async ({ trackId }) => (await data.listTrackExercises(trackId))?.map(summary),
    { readOnlyHint: true },
  );
  register(
    "get_track_exercise",
    "Read your original Track Exercise by exerciseId, including the v2 body, Lesson links, position, revision, learner version hash, auditHash (opaque server-keyed digest of the stored body) and audit level. Use auditHash, not hash, for record_block_audits. Each saved translation includes a read-only status (current or stale) and no answer keys. When updating a translation, send only language and exercise. Order items are sorted by id, not by their solution. Keep solutions, hints, rubrics and Hidden Tests private.",
    z.strictObject({ exerciseId: id }),
    ({ exerciseId }) => data.getTrackExercise(exerciseId),
    { readOnlyHint: true },
  );
}
