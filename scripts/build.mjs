// Build for Vercel and local use. The database is only changed where that is intended:
//   Production        -> migrate and load reference data (branches, catalogue, intakes, first administrator)
//   Preview / others  -> do not touch the database, unless RUN_MIGRATIONS=1 is set (for a staging database of its own)
// Demo data (sample applicants, lecturers, rooms, timetable) loads only when SEED_DEMO=1, never in Production.
import { spawnSync } from "node:child_process";

const env = process.env, production = env.VERCEL_ENV === "production";
const migrate = production || env.RUN_MIGRATIONS === "1";
if (production && env.SEED_DEMO === "1") { console.error("SEED_DEMO=1 is set on Production. Remove it: demo data must never be loaded here."); process.exit(1); }
const run = (args) => { const r = spawnSync("npx", args, { stdio: "inherit", env, shell: process.platform === "win32" }); if (r.status !== 0) process.exit(r.status ?? 1); };

console.log(`[build] environment=${env.VERCEL_ENV ?? "local"} migrate=${migrate} demo=${env.SEED_DEMO === "1"}`);
run(["prisma", "generate"]);
if (migrate) { run(["prisma", "migrate", "deploy"]); run(["prisma", "db", "seed"]); }
else console.log("[build] database left untouched (set RUN_MIGRATIONS=1 to migrate this environment).");
run(["next", "build"]);
