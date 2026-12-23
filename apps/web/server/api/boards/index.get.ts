import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  return boards.list();
});
