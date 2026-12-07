import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { found, rowId } from "../../../utils/input";
import { publishIssue } from "../../../../shared/publish-issue";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const report = found(await data.checkTrack(rowId(event)));
  return report.issues.filter((issue) => issue.code === "quiz_term_not_taught").map(publishIssue);
});
