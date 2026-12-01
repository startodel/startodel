import { defineHandler } from "nuxt/server";
import { availableSignInMethods } from "../../lib/sign-in-methods";
export default defineHandler(() => availableSignInMethods());
