import { defineHandler, setResponseStatus } from "nuxt/server";
import { userData } from "../lib/database";

export default defineHandler(async (event) => {
  const data = await userData(event);
  await data.deleteMcpDiagnostics();
  setResponseStatus(event, 204);
});
