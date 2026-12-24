# 78. Check teaching dependencies before and after drafting

## Status

Proposed

## Context

The [roadmap](../agent-guide/references/roadmap-skeleton.md) links outcomes to Lessons. A correct outline and a strong audit can still leave readers to supply the moves between them. The [offline pilot](../teaching-plan-pilot.md) found an assumed distinction between passing and calling a function, and an experiment substituting another calculation for the file in the opening problem. Counting definitions or adding a grade would leave the underlying design choices unexplained.

## Decision

Develop each outcome in the same private checkpoint as the [Track teaching review](0069-track-teaching-review.md). The [teaching plan](../agent-guide/references/teaching-plan.md) begins with worked solutions, their implicit decisions and a rival account. Compare alternative explanations at a representative difficulty before repeating a repair. Keep one author across Topics. Save private working notes in the host, separate from the learner's reading and the probe register.

Expose a read-only Owner Tool, `check_teaching_plan`. Before writing, check declared dependencies against the proposed order and exact Track Audience quotations. After saving, reread the existing [Lesson review view](0066-lesson-review-view.md) in the Owner's scope. Reject a changed snapshot and locate the first-use and teaching quotations in projection order. Flag unavailable or late support, prompts offered as teaching, uncertain ordering and identical predictions for the intended rule and shortcut. The actual reasoning, example, observations and competing explanations remain subject to inspection. Keep [probe validity](0067-probe-validity.md), [evidence](0068-probe-evidence.md), scoring, publishing and learner state unchanged.

## Consequences

The same process works before the first Lesson exists and after an edit, with no draft writes or second evidence store. The host must preserve the plan for resumption or reconstruct it. A quotation can be irrelevant, a prior can appear under a negation, and a missing premise can escape detection if the author never names it. A limited reading can omit valid teaching. Equal strings can expose a weak contrast. Different strings cannot establish a meaningful difference. The Tool cannot establish mastery, reviewer independence or human learning.

The citation boundary can contain an answer. Follow the existing teaching review protocol for independent checks, including [retractions](0075-probe-isolation-retractions.md) if the reported isolation proves unreliable. The plan uses the original Audience before drafting and the projected Audience for each saved reading.

Use the same v2 reading as the author and replay its ordered `reading.earlierLessonIds` when supplied. A history page can help find an earlier explanation. It cannot extend the selected packet. Preserve the packet’s exposure limits even when every citation matches. A Board Block contributes its title and literal caption only. Check the pinned version’s availability separately. Neither the pin nor the link establishes exposure to the drawing.

## Design sources and limits

These are independently written procedures. No third-party skill text, prompts, examples or software were imported.

- [Richard Catrambone's TAPS paper](https://bpb-us-e1.wpmucdn.com/sites.gatech.edu/dist/b/1555/files/2020/09/Catrambone2011.pdf) and the [CS1 pilot by Margulieux, Morrison and Decker](https://laurenmarg.com/wp-content/uploads/2019/04/fp097-margulieux.pdf) informed comparing solved problems, asking what justified each move and trying another problem from the notes. The original method uses an expert and an unfamiliar interviewer. This single-author adaptation lacks that independence. The [later quasi-experiment](https://link.springer.com/article/10.1186/s40594-020-00222-7) with 265 introductory programming students reported better quizzes and fewer withdrawals or failures, with no statistically significant mean exam gain.
- [Sentance, Waite and Kallia on PRIMM](https://doi.org/10.1080/08993408.2019.1608781) informed predicting, examining a working example and changing it. The [study](https://primmportal.com/wp-content/uploads/2020/10/teaching-computer-programming-with-primm-a-sociocultural-perspective.pdf) involved 493 students aged 11–14 in 13 schools. Neither study evaluates Startodel or adult Node.js tutoring.
- Gareth Manning's [progressions](https://github.com/GarethManning/education-agent-skills/blob/main/skills/curriculum-assessment/learning-progression-builder/SKILL.md), [worked examples](https://github.com/GarethManning/education-agent-skills/blob/main/skills/ai-learning-science/digital-worked-example-sequence/SKILL.md) and [quality guidance](https://github.com/GarethManning/education-agent-skills/blob/main/docs/SKILL_QUALITY.md) ([CC BY-SA 4.0](https://github.com/GarethManning/education-agent-skills/blob/main/LICENSE)) informed locating a stuck point, matching support to it and gradually letting the reader supply a move with feedback.
- [Anthropic's teacher skills](https://github.com/anthropics/k12-teacher-skills), Learning Commons' [audit lenses](https://github.com/learning-commons-org/agent-skills/blob/main/skills/k12-fixing-lesson-plans/references/audit-lenses.md) and [evaluation framework](https://github.com/learning-commons-org/agent-skills/blob/main/evals/README.md) (Apache 2.0) informed comparing the objective with the actual demand and tracing a specific failure to its earliest cause.
- Scibly's [didactic reduction](https://github.com/scibly-dev/skills/blob/main/skills/didactic-reduction/SKILL.md) and [content editing](https://github.com/scibly-dev/skills/blob/main/skills/content-editing/SKILL.md) and Matt Pocock's [teach](https://github.com/mattpocock/skills/blob/main/docs/productivity/teach.md) (MIT) informed retaining a transferable example, editing for depth and continuity, and keeping a durable record of the goal, demonstrated knowledge and next attainable decision.
