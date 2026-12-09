export default defineNitroPlugin((app) => {
  app.hooks.hook("beforeResponse", async (event) => {
    const record = event.context.recordPageVisit;
    if (!record) return;
    const { statusCode } = event.node.res;
    if (
      statusCode < 200 ||
      statusCode >= 300 ||
      !/^text\/html(?:;|$)/i.test(String(event.node.res.getHeader("content-type")))
    )
      return;
    try {
      await record();
    } catch {
      console.error("Page Visit could not be recorded");
    }
  });
});
