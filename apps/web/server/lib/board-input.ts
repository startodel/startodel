import { BoardConflict } from "@startodel/core";
import { createError, setResponseStatus, type RequestEvent } from "nuxt/server";
import { ZodError } from "zod";
import { bodyText, publicOrigin } from "./oauth-http";
import { OAuthError } from "./oauth-policy";

export async function boardWrite<T>(event: RequestEvent, write: (input: unknown) => Promise<T>) {
  if (event.req.headers.get("origin") !== publicOrigin(event))
    throw createError({ status: 403, message: "Expected same origin" });
  let input: unknown;
  try {
    input = JSON.parse(await bodyText(event, "application/json"));
  } catch (error) {
    if (!(error instanceof OAuthError || error instanceof SyntaxError)) throw error;
    throw createError({
      status: error instanceof OAuthError ? error.status : 400,
      message: "Invalid Board request",
    });
  }
  try {
    return await write(input);
  } catch (error) {
    if (error instanceof ZodError)
      throw createError({ status: 400, message: "Invalid Board input" });
    if (!(error instanceof BoardConflict)) throw error;
    const { code, currentRevision, field } = error;
    setResponseStatus(event, 409);
    return { code, currentRevision, field };
  }
}
