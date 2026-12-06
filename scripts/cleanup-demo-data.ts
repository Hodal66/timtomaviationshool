// Removes the demo records the seed created. Dry run by default; add --apply to delete.
// Usage:  npx tsx scripts/cleanup-demo-data.ts            (report only)
//         npx tsx scripts/cleanup-demo-data.ts --apply    (delete, in one transaction)
import { PrismaClient } from "@prisma/client";
import { cleanDemoData } from "../src/lib/demo-cleanup";

const db = new PrismaClient(); const apply = process.argv.includes("--apply");
const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").host; } catch { return "(unknown)"; } })();
console.log(`Database: ${host}\nMode: ${apply ? "APPLY (deleting)" : "dry run (nothing is changed)"}`);
cleanDemoData(db, { apply }).then((r) => { console.log(JSON.stringify(r, null, 2)); if (r.refused) process.exitCode = 2; }).finally(() => db.$disconnect());
