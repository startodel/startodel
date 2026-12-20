import { verificationScheduler } from "../mcp/verification-jobs";
export default defineNitroPlugin((app) => {
  app.hooks.hook("close", () => verificationScheduler.close());
});
