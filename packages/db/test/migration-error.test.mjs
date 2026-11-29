import { expect, test } from "vite-plus/test";
import { migrationFailure } from "../migration-error.mjs";

const url = "postgresql://startodel:secret-password@127.0.0.1:5432/startodel_test";

test("a migration failure reports the database message, code and detail", () => {
  const error = new Error("Failed query: alter table users\nparams: ");
  error.cause = Object.assign(new Error("function uuidv7() does not exist"), {
    code: "42883",
    detail: "No function matches the given name and argument types.",
  });
  expect(migrationFailure(error, url).message).toBe(
    [
      "Startup migrations failed: function uuidv7() does not exist",
      "code: 42883",
      "detail: No function matches the given name and argument types.",
    ].join("\n"),
  );
});

test("a migration failure omits an empty detail and still reports a driver code", () => {
  const error = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:1"), {
    code: "ECONNREFUSED",
  });
  expect(migrationFailure(error, url).message).toBe(
    ["Startup migrations failed: connect ECONNREFUSED 127.0.0.1:1", "code: ECONNREFUSED"].join(
      "\n",
    ),
  );
});

test("a migration failure never includes the connection string", () => {
  const error = new Error(`password authentication failed using ${url}`);
  error.cause = Object.assign(new Error(`could not connect with ${url}`), {
    code: "28P01",
    detail: `connection string ${url} was rejected`,
  });
  const message = migrationFailure(error, url).message;
  expect(message).toContain("code: 28P01");
  expect(message).toContain("detail:");
  expect(message).not.toContain(url);
  expect(message).not.toContain("secret-password");
  expect(message).not.toContain("postgresql://");
});
