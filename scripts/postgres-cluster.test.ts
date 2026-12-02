import { execFileSync } from "node:child_process";
import { expect, test } from "vite-plus/test";

function provision(version: string) {
  // A second Debian cluster owns 5432. Every probe and provisioning command must use 5433.
  return execFileSync(
    "bash",
    [
      "-euc",
      `
    source scripts/postgres-cluster.sh
    pg_version=19
    pg_lsclusters() { printf '%s\\n' '18 main 5432 online' '19 main 5433 online'; }
    pg_isready() { [[ "$*" == "-q -h 127.0.0.1 -p 5433" ]]; }
    sudo() {
      [[ "$1 $2 $3 $4 $5" == "-u postgres psql -p 5433" ]] || exit 2
      case "$*" in
        *server_version_num*) echo "$server_version" ;;
        *"select 1"*) return 0 ;;
        *"create role startodel"*) echo "created role";;
        *"create database startodel_test "*) echo "created test database";;
        *"create database startodel_lab "*) echo "created lab database";;
        *) exit 3 ;;
      esac
    }
    start_postgres
    ensure_databases
    database_exports
  `,
    ],
    { encoding: "utf8", stdio: "pipe", env: { ...process.env, server_version: version } },
  );
}
test("setup uses the configured 19/main port for readiness, provisioning and both URLs", () => {
  const exports = provision("190001");
  expect(exports.split("\n").slice(0, 3)).toEqual([
    "created role",
    "created lab database",
    "created test database",
  ]);
  expect(exports).toContain(':5433/startodel_lab"');
  expect(exports).toContain(':5433/startodel_test"');
});
test("setup refuses to provision a server running another major version", () => {
  expect(() => provision("180006")).toThrow(/expected PostgreSQL 19/i);
});
