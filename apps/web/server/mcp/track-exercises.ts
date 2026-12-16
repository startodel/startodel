import { TrackExerciseInput, TrackExerciseEdit } from "@startodel/core";
import { z } from "zod";
import { expectedRevision, id, type Register, type UserData } from "./register";

export function registerTrackExercises(register: Register, data: UserData) {
  function summary({
    body,
    translations: _private,
    ...row
  }: NonNullable<Awaited<ReturnType<UserData["getTrackExercise"]>>>) {
    return { ...row, title: body.title, goal: body.statement.goal };
  }

  register(
    "create_track_exercise",
    "Create a Track Exercise on your original Track. Use Track Exercises for new practice. Supply the Exercise v2 body with type exercise and no Block id. For a short answer, use answer with mode text and acceptedAnswers, or number with value and tolerance. Optional translation takes language and exercise. For a written explanation, use explain with a rubric. For programming tasks, write and fix need executable Checks and predict asks for program output. Supply one or more distinct Lesson ids in unlockedBy. All must belong to this Track. relatedLessons defaults to unlockedBy. Omit position to append or supply a zero-based position. Returns a summary. Call validate_exercise with the returned id as exerciseId. See read_guide with name lessons-and-blocks.",
    TrackExerciseInput.extend({ trackId: id }),
    async ({ trackId, ...input }) => {
      const row = await data.createTrackExercise(trackId, input);
      if (row) return summary(row);
    },
  );
  register(
    "update_track_exercise",
    "Update your original Track Exercise by exerciseId. Pass expectedRevision from get_track_exercise. Replace the whole v2 body, either Lesson list or the zero-based position. Omitted fields stay unchanged. Omit the full key to keep it on the same Step id and mode (or the same single task); replace acceptedAnswers or both value and tolerance together. Optional translation takes language and exercise; send it with body edits to keep it current. Returns a summary. Call validate_exercise after changing the body.",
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
    "list_track_exercises",
    "List Exercise summaries in position order for your original Track, including Lesson links, revisions and Block Hashes.",
    z.strictObject({ trackId: id }),
    async ({ trackId }) => (await data.listTrackExercises(trackId))?.map(summary),
    { readOnlyHint: true },
  );
  register(
    "get_track_exercise",
    "Read your original Track Exercise by exerciseId, including the v2 body and current translations without answer keys, Lesson links, position, revision and Block Hash. Keep solutions, hints, rubrics and Hidden Tests private.",
    z.strictObject({ exerciseId: id }),
    ({ exerciseId }) => data.getTrackExercise(exerciseId),
    { readOnlyHint: true },
  );
}
