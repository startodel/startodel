import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../lib/database";
import { found, rowId } from "../../../../utils/input";

export default defineHandler(async (event) => {
  const { boards } = await userData(event);
  const { document, revision } = found(await boards.read(rowId(event)));
  const id = getRouterParam(event, "item");
  const item = [...document.nodes, ...document.edges].find((entry) => entry.id === id);
  return { revision, presenterNote: found(item?.content.presenterNote) };
});
