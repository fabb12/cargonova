export interface Env {
  DB: D1Database;
  FILES?: R2Bucket;
  ASSETS?: Fetcher;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  /** Gmail API (OAuth 2.0, scope gmail.modify): vedi docs/SETUP.md */
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  /** Caselle dedicate: le mail lette da qui sono già classificate import o export */
  GMAIL_REFRESH_TOKEN_IMPORT?: string;
  GMAIL_REFRESH_TOKEN_EXPORT?: string;
  GMAIL_QUERY?: string;
  /** Cambi XE (facoltativo): senza queste chiavi si usano i cambi BCE */
  XE_ACCOUNT_ID?: string;
  XE_API_KEY?: string;
}
