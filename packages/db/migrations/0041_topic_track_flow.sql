ALTER TABLE "subject_audits" DROP CONSTRAINT "subject_audits_target";--> statement-breakpoint
ALTER TABLE "subject_audits" ADD CONSTRAINT "subject_audits_target" CHECK (
      num_nonnulls("subject_audits"."track_id", "subject_audits"."topic_id", "subject_audits"."lesson_id") = 1
      and case "subject_audits"."kind"
        when 'track_text' then "subject_audits"."track_id" is not null and "subject_audits"."term_id" is null
        when 'track_flow' then "subject_audits"."track_id" is not null and "subject_audits"."term_id" is null
        when 'topic_summary' then "subject_audits"."topic_id" is not null and "subject_audits"."term_id" is null
        when 'topic_flow' then "subject_audits"."topic_id" is not null and "subject_audits"."term_id" is null
        when 'lesson_summary' then "subject_audits"."lesson_id" is not null and "subject_audits"."term_id" is null
        when 'lesson_flow' then "subject_audits"."lesson_id" is not null and "subject_audits"."term_id" is null
        when 'lesson_term' then "subject_audits"."lesson_id" is not null and "subject_audits"."term_id" is not null and "subject_audits"."term_id" <> ''
        else false end);