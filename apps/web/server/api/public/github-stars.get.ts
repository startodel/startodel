import { createGitHubStarReader } from "../../lib/github-stars";

const readStars = createGitHubStarReader();

export default defineEventHandler(async () => ({ count: await readStars() }));
