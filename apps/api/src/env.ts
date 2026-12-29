export interface Env {
  DB: D1Database;
  FILES?: R2Bucket;
  ASSETS?: Fetcher;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  /** Credenziali OAuth dell'app Google: l'account si collega poi da Impostazioni (docs/SETUP.md) */
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  /** In alternativa al collegamento da Impostazioni */
  GMAIL_REFRESH_TOKEN?: string;
  /** Caselle dedicate: le mail lette da qui sono già classificate import o export */
  GMAIL_REFRESH_TOKEN_IMPORT?: string;
  GMAIL_REFRESH_TOKEN_EXPORT?: string;
  GMAIL_QUERY?: string;
  /** Cambi XE (facoltativo): senza queste chiavi si usano i cambi BCE */
  XE_ACCOUNT_ID?: string;
  XE_API_KEY?: string;
  /** Cifra le credenziali di CargoWise e dei vettori; se manca si usa GMAIL_CLIENT_SECRET */
  CREDENZIALI_SECRET?: string;
}
