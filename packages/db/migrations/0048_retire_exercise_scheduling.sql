-- Every row schedules an Exercise Step, including Steps in unmigrated Lessons.
-- Topic schedules and Practice Quiz scores live in review_items.
DROP TABLE "practice_queue";--> statement-breakpoint
-- Discard pending reveals. Recorded views stay private on exercise_attempts.
DROP TABLE "exercise_solution_views";
