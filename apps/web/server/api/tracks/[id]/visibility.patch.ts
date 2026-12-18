import { createError, defineHandler, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../lib/database";
import { found, rowId } from "../../../utils/input";
import { publishIssue } from "../../../../shared/publish-issue";
import {
  InviteAuditError,
  PublicSlugConflict,
  TrackPublishError,
  TrackVisibility,
} from "@startodel/core";
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = z
    .strictObject({ visibility: TrackVisibility, acceptTerms: z.literal(true).optional() })
    .safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid visibility request" });
  const id = rowId(event);
  try {
    return found(await data.setTrackVisibility(id, input.data.visibility, input.data.acceptTerms));
  } catch (error) {
    if (error instanceof InviteAuditError)
      throw createError({
        status: 409,
        message: error.message,
        data: {
          issues: error.blocks.length
            ? error.blocks.map((issue) =>
                "exerciseId" in issue
                  ? {
                      code: "exercise_audit_" + issue.level,
                      params: { exercise: issue.exerciseId },
                    }
                  : {
                      code: "audit_" + issue.level,
                      params: { lesson: issue.lessonId, block: issue.blockId },
                    },
              )
            : [{ code: "invite_needs_lesson", params: {} }],
        },
      });
    if (error instanceof PublicSlugConflict)
      throw createError({
        status: 409,
        message: error.message,
        data: {
          issues: [
            { code: "public_slug_conflict", params: { slug: error.slug, login: error.login } },
          ],
        },
      });
    if (error instanceof TrackPublishError)
      throw createError({
        status: 409,
        message: error.message,
        data: { issues: error.issues.map(publishIssue) },
      });
    if (error instanceof RangeError) throw createError({ status: 409, message: error.message });
    throw error;
  }
});
