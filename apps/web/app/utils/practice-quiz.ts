import { publicQuizQuestion, type PublicQuizQuestion } from "@startodel/core";
type PracticeQuestion = PublicQuizQuestion & {
  lessonId: string;
  blockId: string;
  index: number;
};
type QuizFeedback = { correctIndex: number; explanation?: string };
type BlockResult = {
  lessonId: string;
  blockId: string;
  perQuestion: boolean[];
  feedback?: QuizFeedback[];
};

/** Keep transport metadata out of UiQuiz. Only a successful submission supplies outcomes. */
export function practiceQuizProps(questions: PracticeQuestion[], results?: BlockResult[]) {
  const visible = questions.map(publicQuizQuestion);
  if (!results) return { questions: visible, result: undefined };
  const blocks = new Map(results.map((block) => [block.lessonId + "/" + block.blockId, block]));
  const perQuestion = questions.map(
    (q) => blocks.get(q.lessonId + "/" + q.blockId)!.perQuestion[q.index]!,
  );
  const feedback = questions.map(
    (q) => blocks.get(q.lessonId + "/" + q.blockId)!.feedback?.[q.index],
  );
  const complete = feedback.filter((item): item is QuizFeedback => item !== undefined);
  return {
    questions: visible,
    result: {
      perQuestion,
      ...(complete.length === questions.length ? { feedback: complete } : {}),
    },
  };
}
