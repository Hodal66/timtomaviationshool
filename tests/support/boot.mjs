// Boots the QA environment: fresh test database, fake SMTP server, production build, production server.
import { execSync, spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { startSmtpSink } from "./smtp-sink.mjs";
import { startAiSink } from "./ai-sink.mjs";

const url = process.env.DATABASE_URL ?? "";
if (!/(\/tas_qa|_test|_qa)(\?|$)/.test(url)) { console.error("Refusing to run against a database not named like a test database."); process.exit(1); }
const env = { ...process.env, SEED_DEMO: "1", CRON_SECRET: "qa-cron-secret-0123456789", RATE_LIMIT_SCALE: "50", AUTH_SECRET: process.env.AUTH_SECRET ?? "qa-only-secret-not-for-production-0123456789abcdef", DATABASE_URL_UNPOOLED: process.env.DATABASE_URL_UNPOOLED ?? url, ADMIN_EMAIL: "admin@test.local", ADMIN_PASSWORD: "localtest-123", SMTP_HOST: "127.0.0.1", SMTP_PORT: "2526", SMTP_SECURE: "false", SMTP_PASS: "qa-test", NEXT_PUBLIC_SITE_URL: `http://localhost:${process.env.QA_PORT ?? 3100}` };
execSync(`psql "${url.split("?")[0]}" -q -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"`, { stdio: "inherit", env });
execSync("npx prisma migrate deploy", { stdio: "ignore", env });
execSync("npx prisma db seed", { stdio: "ignore", env });
/* Synchronous on purpose: the build below must not see cached catalogue data from an earlier run (it would pre-render stale pages). */
for (const p of ["tests/.tmp/state.json", "qa/evidence/axe-results.jsonl", ".next/cache"]) rmSync(p, { recursive: true, force: true });
startSmtpSink(2526, "tests/.tmp/mail.jsonl");
/* AI features run against a local stand-in for the API: no real key, no cost. */
startAiSink(3199, "tests/.tmp/ai-last.json");
Object.assign(env, { AI_ENABLED: "1", ANTHROPIC_API_KEY: "qa-fake-key", ANTHROPIC_BASE_URL: "http://127.0.0.1:3199" });
execSync("npx next build", { stdio: "ignore", env });
const srv = spawn("npx", ["next", "start", "-p", String(process.env.QA_PORT ?? 3100)], { stdio: "inherit", env });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { srv.kill(); process.exit(0); });
