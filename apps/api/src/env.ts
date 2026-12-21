export interface Env {
  DB: D1Database;
  FILES?: R2Bucket;
  ASSETS?: Fetcher;
  /** Se impostato, tutte le chiamate /api richiedono "Authorization: Bearer <APP_TOKEN>". In produzione usare Cloudflare Access. */
  APP_TOKEN?: string;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  /** Gmail API (OAuth 2.0, scope gmail.modify): vedi docs/SETUP.md */
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_QUERY?: string;
}
