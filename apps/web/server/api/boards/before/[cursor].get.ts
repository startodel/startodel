import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  return boards.list(rowId(event, "cursor"));
});
