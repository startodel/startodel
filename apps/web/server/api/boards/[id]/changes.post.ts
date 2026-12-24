import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { boardWrite } from "../../../lib/board-input";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  const id = rowId(event);
  const requireCurrentRevision = event.req.headers.get("x-startodel-board-placement") === "auto";
  return boardWrite(event, async (input) =>
    found(await boards.apply(id, input, "session", { requireCurrentRevision })),
  );
});
