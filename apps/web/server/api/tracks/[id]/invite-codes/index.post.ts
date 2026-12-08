import { defineHandler } from "nuxt/server";
import { userData } from "../../../../lib/database";
import { found, rowId, readTrackInput } from "../../../../utils/input";
import { InviteCodeBatch } from "@startodel/core";
export default defineHandler(async (event) => {
  const data = await userData(event);
  return found(
    await data.issueInviteCodes(rowId(event), await readTrackInput(event, InviteCodeBatch)),
  );
});
