import { expect, test } from "vite-plus/test";
import { authoringHint, type UserData } from "../server/mcp/register";

const track = { id: "11111111-1111-4111-8111-111111111111", slug: "contours" };
const topic = {
  id: "22222222-2222-4222-8222-222222222222",
  slug: "intervals",
  title: "Intervals",
};

function data(authoring: {
  totalTopics: number;
  emptyTopics: number;
  next: { id: string; slug: string; title: string }[];
}): UserData {
  return {
    async getTrackAuthoring(trackId: string) {
      expect(trackId).toBe(track.id);
      return { track, ...authoring };
    },
  } as UserData;
}

test("zero attached Topics tell the client to create or reuse Topics and attach them", async () => {
  expect(await authoringHint(data({ totalTopics: 0, emptyTopics: 0, next: [] }), track.id)).toEqual(
    {
      track,
      totalTopics: 0,
      emptyTopics: 0,
      next: [],
      message:
        "No Topics are attached. Next: call upsert_topics to create Topics or list_topics to reuse them, then attach_topics_to_track.",
    },
  );
});

test("one empty Topic tells the client to write its Lesson", async () => {
  expect(
    await authoringHint(data({ totalTopics: 1, emptyTopics: 1, next: [topic] }), track.id),
  ).toEqual({
    track,
    totalTopics: 1,
    emptyTopics: 1,
    next: [topic],
    message:
      "1 of 1 Topic has no Lessons. Read teaching-plan via read_guide and use check_teaching_plan before you call create_lesson for intervals. Do not finish until emptyTopics is 0, or tell the user which Topics remain and give a continue prompt.",
  });
});

test("populated Topics lead to the teaching review before check_track", async () => {
  expect(await authoringHint(data({ totalTopics: 1, emptyTopics: 0, next: [] }), track.id)).toEqual(
    {
      track,
      totalTopics: 1,
      emptyTopics: 0,
      next: [],
      message:
        "Every Topic has Lessons. Use get_guide in author mode for this Track. Recheck the saved reading with check_teaching_plan. Follow teaching-review across Topics before grading and check_track.",
    },
  );
});
