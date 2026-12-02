/**
 * Open test mode: skips the staff sign-in so the team can try every screen while the specification is being tested.
 * It is OFF unless OPEN_TEST_MODE=1 is set, and it is always OFF on Vercel Production, whatever the setting.
 * Keep this file free of database imports: the middleware (edge runtime) uses it too.
 */
export const OPEN_ROLES = ["ADMIN", "ACADEMIC", "ADMISSIONS", "FINANCE", "BRANCH_MANAGER", "MARKETING", "LECTURER"] as const;
export type OpenRole = (typeof OPEN_ROLES)[number];
export const OPEN_COOKIE = "tas_open_role";
export const openTestMode = () => process.env.OPEN_TEST_MODE === "1" && process.env.VERCEL_ENV !== "production";
export const pickRole = (v: unknown): OpenRole => ((OPEN_ROLES as readonly string[]).includes(String(v)) ? (v as OpenRole) : "ADMIN");
/** The test user for a role. The address cannot receive mail and the account has no usable password. */
export const openEmail = (r: OpenRole) => `open-${r.toLowerCase().replace(/_/g, "-")}@open-test.local`;
