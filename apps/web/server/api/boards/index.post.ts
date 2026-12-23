import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import { boardWrite } from "../../lib/board-input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  return boardWrite(event, (input) => boards.create(input));
});
