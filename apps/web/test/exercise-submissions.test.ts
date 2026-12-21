import { expect, test } from "vite-plus/test";
import { createExerciseSubmissions } from "../app/utils/exercise-submissions";

test("a retry matches the submitted contents, not mutable file or order references", () => {
  const submissions = createExerciseSubmissions();
  const files = { "b.js": "b", "a.js": "a" };
  const first = submissions.begin(null, { files });
  expect(submissions.begin(null, { files: { "a.js": "a", "b.js": "b" } }).body).toEqual(first.body);
  files["a.js"] = "changed";
  const changed = submissions.begin(null, { files });
  expect(changed.body.submissionId).not.toBe(first.body.submissionId);
  expect(first.body).toMatchObject({ files: { "a.js": "a" } });
  // A stale completion cannot retire the newer in-flight delivery.
  first.settle();
  expect(submissions.begin(null, { files }).body).toEqual(changed.body);
  changed.settle();
  expect(submissions.begin(null, { files }).body.submissionId).not.toBe(changed.body.submissionId);

  const order = ["a", "b"];
  const original = submissions.begin("order", { order });
  order.reverse();
  expect(submissions.begin("order", { order }).body.submissionId).not.toBe(
    original.body.submissionId,
  );
  expect(original.body).toMatchObject({ order: ["a", "b"] });
});

test("submission identities are private to the page, revision, Step and self-assessment", () => {
  const page = createExerciseSubmissions();
  const payload = { answer: "Answer", assessment: "not-yet" } as const;
  const first = page.begin("one", payload);
  const two = page.begin("two", payload);
  expect(two.body.submissionId).not.toBe(first.body.submissionId);
  expect(page.begin("one", payload).body).toEqual(first.body);
  expect(page.begin("one", { ...payload, assessment: "got-it" }).body.submissionId).not.toBe(
    first.body.submissionId,
  );
  expect(createExerciseSubmissions().begin("two", payload).body.submissionId).not.toBe(
    two.body.submissionId,
  );
  page.clear();
  expect(page.begin("two", payload).body.submissionId).not.toBe(two.body.submissionId);
});
