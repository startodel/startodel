// Keep the secret out of the healthcheck command and Docker inspection logs.
const response = await fetch("http://127.0.0.1:8080/v1/health", {
  headers: { authorization: "Bearer " + process.env.RUNNER_SECRET },
});
if (!response.ok) process.exitCode = 1;
