import { seedExerciseLesson } from "./exercise-lesson.ts";
import { forUser, type Database } from "@startodel/db";
import { randomUUID } from "node:crypto";

// A Track with one complete Topic and a pending judgment. No existing catalog data.
export async function nodeTrack(db: Database, ownerId: string) {
  const author = forUser(db, ownerId);
  const track = await author.createTrack({
    title: "Node.js streams",
    slug: "streams-" + randomUUID(),
  });
  const topic = await author.upsertTopic({ slug: "backpressure", title: "Backpressure" });
  await author.attachTopics(track.id, [topic.slug]);
  const lesson = await seedExerciseLesson(db, author, {
    topicId: topic.id,
    title: "Pause a writable stream",
    blocks: [
      {
        type: "theory",
        id: "why",
        markdown: "If write returns false, wait for drain before sending more data.",
      },
      {
        type: "quiz",
        id: "buffer",
        questions: [
          {
            prompt: "When can the producer resume?",
            options: [{ text: "On close" }, { text: "On drain" }],
            correctIndex: 1,
          },
        ],
      },
      { type: "exercise", id: "pause", prompt: "Pause the producer.", solution: "Wait for drain." },
    ],
  });
  await db.$client.query("update tracks set visibility='public' where id=$1 and user_id=$2", [
    track.id,
    ownerId,
  ]);
  return { track, topic, lesson };
}

export async function studyNode(
  reader: ReturnType<typeof forUser>,
  { track, topic, lesson }: Awaited<ReturnType<typeof nodeTrack>>,
) {
  await reader.openTopic(topic.id);
  await reader.markLessonRead(lesson.id);
  await reader.recordQuizAttempt(lesson.id, "buffer", [{ choice: 0 }], "mcp");
  const attempt = await reader.saveExerciseAttempt(lesson.id, "pause", "Wait for drain.", track.id);
  await reader.assessExerciseAttempt(lesson.id, "pause", attempt!.id, "got-it");
  const anchor = (await reader.getMastery(topic.id))!.topicId;
  const revision = (await reader.getPractice(anchor))!.revision;
  await reader.submitPractice(anchor, revision, [
    {
      lessonId: lesson.id,
      blockId: "buffer",
      answers: [{ choice: 0 }],
      reasks: [{ questionIndex: 0, variant: null, response: { choice: 1 } }],
    },
  ]);
  await reader.recordReviewResult(topic.id, "weak");
  const session = (await reader.startGrill({ trackId: track.id, title: "Stream events" }))!;
  const question = (await reader.addGrillQuestion(session.id, {
    topicId: topic.id,
    prompt: "What does drain mean?",
  }))!;
  await reader.answerGrillQuestion(question.id, "It is safe to resume.", "mcp");
  return { session, question, anchor, revision };
}
