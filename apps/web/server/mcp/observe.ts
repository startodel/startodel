import type { RecordMcpOutcome } from "@startodel/db";
import type { z } from "zod";

type Validate = z.ZodType["~standard"]["validate"];
export type ObserveValidation = (validate: Validate) => Validate;

// SDK 2.4 hands the parsed object to the handler and its structuredContent to
// output validation by identity. Weak keys correlate concurrent calls without
// retaining either object. Only the registered name and two scalars leave here.
export function observeTool(name: string, record: RecordMcpOutcome) {
  const starts = new WeakMap<object, number>();
  function take(key: object) {
    const start = starts.get(key);
    starts.delete(key);
    return start;
  }
  function finish(start: number, outcome: Parameters<RecordMcpOutcome>[1]) {
    const ms = Math.min(300_000, Math.max(0, Math.round(performance.now() - start)));
    try {
      void Promise.resolve(record(name, outcome, ms)).catch(() => {});
    } catch {
      // A diagnostic must never change a Tool result.
    }
  }
  const input: ObserveValidation =
    (validate) =>
    async (...args) => {
      const start = performance.now();
      try {
        const result = await validate(...args);
        if (result.issues?.length) finish(start, "invalid_input");
        else if ("value" in result && result.value && typeof result.value === "object")
          starts.set(result.value, start);
        return result;
      } catch (error) {
        finish(start, "invalid_input");
        throw error;
      }
    };
  const output: ObserveValidation =
    (validate) =>
    async (...args) => {
      const start = take(args[0] as object);
      try {
        const result = await validate(...args);
        if (start !== undefined)
          finish(start, result.issues?.length ? "invalid_output" : "success");
        return result;
      } catch (error) {
        if (start !== undefined) finish(start, "invalid_output");
        throw error;
      }
    };
  return {
    input,
    output,
    complete(
      args: object,
      error: "not_found" | "tool_error" | undefined,
      validateOutput: boolean,
      structured?: object,
    ) {
      const start = take(args);
      if (start === undefined) return;
      // isError skips output validation. Missing structuredContent fails before it.
      if (error || !validateOutput) finish(start, error ?? "success");
      else if (!structured) finish(start, "invalid_output");
      else starts.set(structured, start);
    },
  };
}
