import { TrackExerciseInput } from "@startodel/core";
import { z } from "zod";
import { expectedRevision, id, type Register, type UserData } from "./register";

export function registerTrackExercises(register: Register, data: UserData) {
  function summary({
    body,
    ...row
  }: NonNullable<Awaited<ReturnType<UserData["getTrackExercise"]>>>) {
    return { ...row, title: body.title, goal: body.statement.goal };
  }

  register(
    "migrate_lesson_exercises",
    "Move Exercise v2 Blocks from your original Lesson to every Track containing it. Pass lessonId and dryRun (required). Start with dryRun true to preview conversions, destination Tracks, zero-based positions and skipped Blocks without writing. Review all destinations before using false. The Tool appends eligible Exercises in order, copies Translations, links learner history and removes the converted Blocks atomically. Use draft_exercise_migration for legacy Exercises first. See read_guide with name lessons-and-blocks.",
    z.strictObject({ lessonId: id, dryRun: z.boolean() }),
    ({ lessonId, dryRun }) => data.migrateLessonExercises(lessonId, dryRun),
  );
  register(
    "create_track_exercise",
    "Create a Track Exercise on your original Track. Use Track Exercises for new practice. Supply the Exercise v2 body with type exercise and no Block id. Every write and fix task needs executable Checks. Supply one or more distinct Lesson ids in unlockedBy. All must belong to this Track. relatedLessons defaults to unlockedBy. Omit position to append or supply a zero-based position. Returns a summary. Call validate_exercise with the returned id as exerciseId. See read_guide with name lessons-and-blocks.",
    TrackExerciseInput.extend({ trackId: id }),
    async ({ trackId, ...input }) => {
      const row = await data.createTrackExercise(trackId, input);
      if (row) return summary(row);
    },
  );
  register(
    "update_track_exercise",
    "Update your original Track Exercise by exerciseId. Pass expectedRevision from get_track_exercise. Replace the whole v2 body, either Lesson list or the zero-based position. Omitted fields stay unchanged. Returns a summary. Call validate_exercise after changing the body.",
    TrackExerciseInput.partial()
      .extend({ exerciseId: id, expectedRevision })
      .refine(
        ({ body, unlockedBy, relatedLessons, position }) =>
          body || unlockedBy || relatedLessons || position !== undefined,
        "Supply a body, Lesson links or position",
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
    "Read your original Track Exercise by exerciseId, including the full v2 body, Lesson links, position, revision and Block Hash. Keep solutions, hints, rubrics and Hidden Tests private.",
    z.strictObject({ exerciseId: id }),
    ({ exerciseId }) => data.getTrackExercise(exerciseId),
    { readOnlyHint: true },
  );
}
