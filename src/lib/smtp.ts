/** Connection settings for sending email. Pure, so it can be tested without a mail server. */
export type SmtpEnv = Record<string, string | undefined>;
const LOCAL = /^(127\.0\.0\.1|localhost|::1)$/;
export function smtpOptions(env: SmtpEnv, fromAddress: string) {
  const host = env.SMTP_HOST?.trim() || "smtp.gmail.com", port = Number(env.SMTP_PORT ?? 465);
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE === "true" : port === 465;
  // Encryption is never switched off for a real mail host. Only the local test mail sink (127.0.0.1) skips it.
  const tls = secure ? {} : LOCAL.test(host) ? { ignoreTLS: true } : { requireTLS: true };
  return { host, port, secure, ...tls, auth: { user: env.SMTP_USER?.trim() || fromAddress, pass: env.SMTP_PASS }, connectionTimeout: 8000, socketTimeout: 12000 };
}
