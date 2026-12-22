import type { ExtraField } from "./validate";

export interface LeadConfig {
  /** Project slug, e.g. "power-construction-website". Identifies the site in the central log. */
  site: string;
  /** Shown in the email subject and heading, e.g. "Power Construction". */
  businessName: string;
  /**
   * Display phone, used in the "please call us" messages, e.g. "(609) 555-0100". A site that
   * publishes no phone passes an email address instead; the messages then say "email us at".
   */
  phone: string;
  /** Domain fragments. ALWAYS include "localhost" and ".vercel.app". */
  allowedOrigins: string[];
  /** Who receives the lead email. */
  recipients: string[];
  /** Defaults to "<businessName> Leads <leads@resend.getroundhouse.com>". */
  from?: string;
  /** The client's leads sheet — linked as a button in every lead email. */
  leadsSheetUrl?: string;
  /** Prepended to the email subject, e.g. "[TEST] " for a site that hasn't launched. */
  subjectPrefix?: string;
  /** Heading and button colour in the lead email. */
  brandColor?: string;
  /** Fields beyond name / phone / email / message, e.g. address. */
  extraFields?: ExtraField[];
  /** Where a no-JavaScript visitor is redirected after submitting. Defaults to "/". */
  successPath?: string;
  /**
   * Per-IP count of DELIVERABLE submissions (counted after every spam check). Over `limit`
   * (default 5 per 10 minutes) the lead is delivered and flagged; over `floodLimit`
   * (default 30) it is withheld and logged in full. `false` disables it. Uses Upstash Redis
   * when UPSTASH_REDIS_REST_URL / _TOKEN (or KV_REST_API_URL / _TOKEN) are set, otherwise an
   * in-memory count per instance. Never withholds because of its own failure.
   */
  rateLimit?: { limit?: number; floodLimit?: number; windowMinutes?: number } | false;
  /** Whether Cyrillic/Greek is flagged in the central log. Defaults to true. Never withholds a lead. */
  nonLatin?: boolean;
  /** Defaults to process.env.GOOGLE_SHEET_WEBHOOK. */
  sheetWebhook?: string;
  /** How the client's Apps Script expects the row: JSON POST (default) or GET query params. */
  sheetMethod?: "POST" | "GET";
  /**
   * Reshape the row for the client's existing Apps Script, e.g. rename keys or add a
   * constant ({ sheet: "Brandon Google Ads" }). Receives name, phone, email, message,
   * source, every extra field, leadId and submittedAt.
   */
  sheetPayload?: (lead: Record<string, string>) => Record<string, string>;
  /**
   * The client's Roundhouse CRM inbound-webhook URL (WF-01 Website Lead Intake, 2.73.0).
   * Defaults to process.env.GHL_WEBHOOK; unset = no CRM delivery. Every delivered lead —
   * site forms and Facebook lead forms alike — is posted there in parallel with the sheet
   * and email. Withheld and monitor leads never are; flags are never sent. A CRM failure
   * never changes the visitor's answer: it logs delivered-ghl-failed (not urgent).
   */
  ghlWebhook?: string;
  /** Defaults to process.env.RESEND_API_KEY. */
  resendApiKey?: string;
  /**
   * Meta Conversions API (2.53.0). Set ONLY on a route whose form is a Facebook/Instagram ad
   * destination. Each delivered lead sends one server-side event with event_id = leadId;
   * the thank-you page fires the browser Pixel with the same id (fireMetaLead) so Meta
   * counts it once. Withheld, duplicate and monitor submissions never send.
   */
  metaCapi?: MetaCapiConfig;
}

export interface MetaCapiConfig {
  /** Defaults to process.env.META_PIXEL_ID, then NEXT_PUBLIC_META_PIXEL_ID. */
  pixelId?: string;
  /** Defaults to process.env.META_CAPI_TOKEN (Events Manager → Settings → Conversions API). */
  accessToken?: string;
  /** Defaults to "Lead". */
  eventName?: string;
  /** Extra field holding a ZIP, hashed as `zp`. Defaults to "zip". */
  zipField?: string;
  /** Constant user_data hashed for every event, e.g. { st: "hi", country: "us" }. */
  userData?: Record<string, string>;
  /** Defaults to process.env.META_TEST_EVENT_CODE — set while testing in Events Manager. */
  testEventCode?: string;
  /** Graph API version. Defaults to v21.0. */
  apiVersion?: string;
}

/** The entire server side of a Roundhouse contact form. */
export declare const MAX_BODY_BYTES: number;
export declare const MONITOR_EMAIL_SINK: string;
export declare function isMonitorRequest(req: Request): boolean;
export declare function readOpenTime(body: Record<string, unknown>): { jsRan: boolean; openMs: number | null };
export declare function automationSignals(input: {
  body: Record<string, unknown>;
  headers: Headers;
  allowedOrigins?: string[];
  jsRan: boolean;
  openMs: number | null;
}): { strong: string[]; weak: string[]; honeypot: string };
export declare function sheetAccepted(res: Response): Promise<{ ok: boolean; detail: string }>;
/** Rules whose match withholds a lead (logged in full) rather than flagging it. */
export declare const WITHHELD_CONTENT_RULES: Set<string>;
/** Steps 8–9: client sheet + Resend email in parallel, then the central log. Shared with meta-lead. */
export declare function deliverLead(input: {
  site: string;
  config: LeadConfig;
  lead: Record<string, string>;
  leadId: string;
  record: Record<string, unknown>;
  flags?: string[];
  logFields: Record<string, unknown>;
  emailOpts?: { heading?: string; sourceLabel?: string; details?: Array<[string, string]>; attachments?: Array<{ filename: string; content: string }> };
}): Promise<{ captured: boolean; sheet: unknown; email: unknown }>;
export declare function handleLead(req: Request, config: LeadConfig): Promise<Response>;
export default handleLead;
