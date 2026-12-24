import { defineHandler } from "nuxt/server";
import { boardScene } from "../../../../app/ui-types/board-workspace";
import { userData } from "../../../lib/database";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  return boardScene(found(await boards.read(rowId(event))));
});
