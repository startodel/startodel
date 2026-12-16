import { createDatabase } from "./src/index.ts";
import { migrateLegacyExercises, MigrationBlocked } from "./src/migrate-legacy-exercises.ts";

const args = process.argv.slice(2);
const mode = args[0];
const url = process.env.DATABASE_URL;
if (args.length !== 1 || (mode !== "dry-run" && mode !== "apply") || !url) {
  console.error("Set DATABASE_URL and run pnpm db:migrate-legacy-exercises dry-run|apply.");
  process.exitCode = 2;
} else {
  const db = createDatabase(url);
  try {
    const report = await migrateLegacyExercises(db, mode);
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    // Drizzle errors may include source text and solutions. Never echo SQL or parameters.
    console.error(
      error instanceof MigrationBlocked
        ? error.message
        : "Migration failed. Check the database and verify the current state before retrying.",
    );
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
