// Secrets are not in wrangler.jsonc, so the generated types do not include them.
interface Env {
  RESEND_API_KEY?: string;
  OWNER_EMAIL?: string;
}
