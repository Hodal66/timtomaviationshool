/** The parts of the template library that run in the browser (no database). */
export const VAR_HELP: Record<string, string> = { name: "First name", fullName: "Full name", reference: "Application reference", programme: "Programme name", branch: "Branch", intake: "Intake", schedule: "Weekday or weekend", link: "Link to the tracking page", school: "School name", signature: "School name, phone and address", invoiceRef: "Invoice reference", description: "What the invoice is for", amount: "Amount with currency", kind: "Document name" };
const PH = /\{\{\s*([A-Za-z]+)\s*\}\}/g;
export const placeholders = (s: string) => [...new Set([...s.matchAll(PH)].map((m) => m[1]))];
export const render = (s: string, vars: Record<string, string | undefined>) => s.replace(PH, (m, k: string) => (vars[k] !== undefined ? vars[k]! : m));
