import { createError, defineHandler, readBody, setResponseStatus } from "nuxt/server";
import { z } from "zod";
import { studyOrder, TrackSlug } from "@startodel/core";
import { userData } from "../../lib/database";
import { limitInviteRedemption } from "../../lib/invite-rate-limit";
import { found } from "../../utils/input";
export default defineHandler(async (event) => {
  const own = await userData(event);
  const input = z
    .strictObject({ login: z.string().min(1), slug: TrackSlug, code: z.string().optional() })
    .safeParse(await readBody(event));
  if (!input.success)
    throw createError({ status: 400, message: "Expected a login and Track Slug" });
  if (input.data.code !== undefined) await limitInviteRedemption(event);
  try {
    const { created, ...enrollment } = found(
      await own.enrollTrack(input.data.login, input.data.slug, input.data.code),
    );
    const graph = found(await own.getTrackGraph(enrollment.trackId));
    let lessonId = graph.nextLesson?.id;
    if (created) {
      const first = studyOrder(
        graph.topics,
        graph.edges.map((e) => ({ from: e.fromTopicId, to: e.toTopicId })),
      ).find((topic) => topic.lessonCount > 0);
      lessonId = first && (await own.listLessonSummaries(first.id))[0]?.id;
    }
    setResponseStatus(event, created ? 201 : 200);
    return { ...enrollment, lessonId };
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
