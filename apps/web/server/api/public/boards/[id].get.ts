import { defineHandler } from "nuxt/server";
import { publicData } from "../../../lib/public-reader";
import { found, rowId } from "../../../utils/input";

export default defineHandler(async (event) => found(await publicData().boardVersion(rowId(event))));
