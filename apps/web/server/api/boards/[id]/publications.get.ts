import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  return found(await boards.publications(rowId(event)));
});
