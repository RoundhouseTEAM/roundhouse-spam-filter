/**
 * Roundhouse lead handler — the ENTIRE server side of a contact form, in one place.
 *
 * Every client site used to carry its own copy of this logic in app/api/contact/route.ts.
 * The copies drifted: a fix made on one site on one day was still missing on another a
 * week later, and real leads were lost in the gap (Indiana Flow's hidden-input wipe fixed
 * 9/15 was still live on Power Construction 9/16; the Brandon form could not submit at all
 * for 16 days). A site's route is now:
 *
 *   import { handleLead } from "@roundhouse/spam-filter/lead";
 *   export const POST = (req: Request) => handleLead(req, LEAD_CONFIG);
 *
 * WHEN IN DOUBT, DELIVER IT — 2.6.0 (Philip, 2026-09-16)
 * ──────────────────────────────────────────────────────
 * Up to 2.5.0 every spam rule was a hard block: one matching phrase, a fast device clock,
 * or a sixth lead from an office IP withheld a real customer from the client while they
 * saw "thanks". A lost $10,000 job costs far more than a spam email, so now:
 *
 *  - WITHHELD (silent success, logged in full) only on evidence a customer can't produce:
 *      an oversized body, a request posted from another website (Sec-Fetch-Site),
 *      a confirmed spammer's email domain or phone number, HTML/BBCode link markup
 *      (`<a href=`, `[url=`), a flood from one IP, TWO automation signals together
 *      (see AUTOMATION below), or — since 2.59.0 — a lead the form's JavaScript never
 *      touched (step 4b; withheld with an urgent alert when it reads like a customer).
 *  - DELIVERED AND FLAGGED everything else that used to block: keyword phrases, odd TLDs,
 *      gibberish, Cyrillic/Greek, a wrong origin, a too-fast submit or a filled honeypot
 *      on its own, more than 5 leads from one IP. The client gets the lead
 *      exactly as normal (no label in their inbox); the central log gets a
 *      "delivered-flagged" row so the rules can be tuned.
 *  - VISIBLE messages for anything a person can fix (validation.js).
 *
 * ORDER
 * ─────
 *  1. Size / cross-site         withheld
 *  2. Automation signals        collected; withheld only when two line up
 *     Link markup (<a href>)    withheld — only a link-spam bot writes it
 *  3. Validation                visible per-field messages
 *  4. Content (non-Latin, list) blocklisted domain/phone withheld; the rest flagged
 *  4b. No JavaScript (2.59.0)   withheld, urgent alert if it reads like a customer
 *  5. Double-click              same lead within 2 minutes → the first lead's id
 *  5b. Repeat (2.49.0)          an identical lead already delivered in 30 days → withheld;
 *                               a 60+ char message delivered twice → 3rd copy on withheld
 *  6. Rate limit                over `limit` flagged; over `floodLimit` withheld
 *  7. Record                    the full lead goes to the Vercel logs BEFORE any delivery
 *  8. Deliver                   client sheet and Resend email in parallel; each counts only
 *                               on a verified answer. Either one keeps the lead. Both
 *                               failing → the visitor is told to call.
 *  9. Log                       flags and any partial failure, after delivery, in parallel
 *
 * Withheld submissions return exactly the same response as a real lead EXCEPT
 * `delivered`, which is what conversions fire on.
 *
 * A delivered lead that carries any automation signal (2.55.0) answers
 * `{ ok, delivered: true, conversion: false }` with NO leadId (native: the success page
 * with no `?lead=`), so no Google Ads / GA / Meta conversion can fire for it.
 *
 * MONITOR MODE (2.7.0)
 * ────────────────────
 * The daily monitor submits a real lead through each live form with the header
 * `x-roundhouse-monitor: <LEAD_MONITOR_SECRET>`. It runs every check above for real —
 * the live domain against allowedOrigins, validation, classification, the env vars,
 * the Resend key, quota and sending domain — but it never reaches the client: the
 * email goes to Resend's test inbox (delivered@resend.dev), the client's sheet is not
 * written, nothing is logged centrally, and `delivered` is false so no conversion can
 * fire. The response carries a `monitor` block saying exactly what happened.
 *
 * Works with both a fetch() JSON post (the shared form) and a native form post (a
 * visitor whose JavaScript never ran): JSON in → JSON out, form post in → redirect or a
 * plain HTML page out.
 */

import { checkSpam, checkContent, findLinkMarkup, findBlockedTemplate, findBlockedKeyword, logBlocked, NO_JS_BLOCKED_MESSAGES } from "./index.js";
import { callAppsScript, afterResponse } from "./apps-script.js";
import { sendMetaLead } from "./meta-capi.js";
import { isAssignedAreaCode } from "./area-codes.js";
import { checkRateLimit, clientIp, DEFAULT_LIMIT, DEFAULT_WINDOW_MS, DEFAULT_FLOOD_LIMIT } from "./ratelimit.js";
import { repeatKeys, checkRepeat, recordDelivered, senderKeys, businessId, checkSender, recordSender } from "./repeat.js";
import {
  validateLead,
  normalizePhone,
  isChecked,
  deliveryFailedMessage,
  STANDARD_FIELDS,
  FILE_MAX_BYTES,
  PDF_MAGIC,
} from "./validate.js";

/**
 * Largest request accepted. The biggest possible real submission — every field at its
 * maximum, a 600-character message and a long Google Ads URL — is under 10 KB, so 64 KB
 * can never cut off a real lead; it only stops someone POSTing megabytes at the endpoint.
 */
export const MAX_BODY_BYTES = 64 * 1024;

const MIN_FILL_MS = 1500;

// A User-Agent that names itself a bot or an HTTP library (2.55.0). No browser a person
// uses sends one: Andrews got "VeraFormaBot/1.0 (+https://veraforma.fit/…)" on 2026-11-18.
// "CUBOT" phones don't match — "bot" must start a word or sit right before a "/".
const BOT_USER_AGENT =
  /\bbot\b|[a-z]bot\/|crawler|spider|scrapy|headlesschrome|curl\/|wget\/|python-requests|python-urllib|aiohttp|go-http-client|okhttp|axios\/|node-fetch|undici|libwww-perl|java\/\d/i;

// Every browser a person uses names its rendering engine: AppleWebKit (Chrome, Safari,
// Edge, every phone browser and in-app browser), Gecko/ (Firefox), Trident (old IE) or
// Presto (old Opera). A User-Agent with none of them is a script (2.82.0, Philip
// 2026-12-18): a bare "Mozilla/5.0" (Neil Fox, 3 sites) or "SunriseTranscriptionReach/1.0"
// (HiberChat, ~20 copies). An EMPTY User-Agent is not judged — privacy tools strip it.
const BROWSER_ENGINE = /applewebkit|gecko\/|trident|presto/i;

/** The User-Agent if it names a bot or HTTP library or no browser engine, else "". */
export function botUserAgent(ua) {
  if (!ua) return "";
  return BOT_USER_AGENT.test(ua) || !BROWSER_ENGINE.test(ua) ? ua : "";
}

/**
 * A keyboard-mash email address (2.56.0): the part before the @ is 6+ letters with no
 * vowel (y counts) and no digit — "hdfjjvg@gmail.com", "jdfjjvff@gmail.com" (Newman's
 * bot, 2026-11-20). Initials ("jkl@", "rjb1972@") are too short or have digits.
 * @returns {string} the address, or "".
 */
export function mashedEmail(email) {
  const e = String(email ?? "").trim().toLowerCase();
  const local = e.split("@")[0].split("+")[0].replace(/\./g, "");
  return e.includes("@") && /^[a-z]{6,}$/.test(local) && !/[aeiouy]/.test(local) ? e : "";
}

/**
 * Words only, lowercase — for comparing the honeypot to what the visitor typed.
 * @param {string} v
 */
function words(v) {
  return String(v ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
const AUTOFILL_MIN_OPEN_MS = 3000;
/** An old-style `_ts` implying the page was open longer than this is a wrong clock. */
const MAX_PLAUSIBLE_OPEN_MS = 7 * 24 * 60 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;
// Generous on purpose. Apps Script routinely takes 5–15s (cold start, script lock), and
// the 6s limit shipped in 2.0.0 aborted a real Power Construction sheet write on
// 2026-09-16. The run and the read of its answer are timed separately (apps-script.js).
// Sheet and email run in parallel, so the slowest path is ~29s of delivery plus ~28s of
// central logging after the response — inside the routes' maxDuration = 60.
const SHEET_TIMEOUT_MS = 25000;
const SHEET_READ_TIMEOUT_MS = 4000;
const EMAIL_TIMEOUT_MS = 15000;
// The client's CRM (Roundhouse CRM inbound webhook, 2.73.0). Never decides whether a lead counts.
const GHL_TIMEOUT_MS = 10000;

/** Resend's sink address: a real send through the real key and domain, delivered nowhere. */
export const MONITOR_EMAIL_SINK = "delivered@resend.dev";

/** Whether this request is the daily monitor, proven by the shared secret. */
export function isMonitorRequest(req) {
  const secret = process.env.LEAD_MONITOR_SECRET ?? "";
  const given = req.headers.get("x-roundhouse-monitor") ?? "";
  if (secret.length < 16 || given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) diff |= secret.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** Checks whose failure means the request did not come from a person on our form. */
export const WITHHELD_CONTENT_RULES = new Set(["email-domain", "email-address", "phone", "mention", "link-markup", "template", "blocked-keyword", "blocked-name"]);

/**
 * Double-click guard. In-memory on purpose: a repeat click lands a second or two later
 * and almost always on the same warm instance. Not a cross-instance guarantee.
 */
const recent = new Map();

function isDuplicate(key) {
  const now = Date.now();
  for (const [k, v] of recent) if (now - v.at > DUPLICATE_WINDOW_MS) recent.delete(k);
  return recent.get(key);
}

function str(v) {
  return typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
}

function num(v) {
  const n = typeof v === "number" ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : null;
}

function esc(s) {
  return String(s ?? "").replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

async function fetchWithTimeout(url, options, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function newLeadId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function redirect(location) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

/** A minimal page for the rare visitor whose JavaScript never ran. */
function htmlPage(title, lines, backHref, status) {
  const items = lines.map((l) => `<li>${esc(l)}</li>`).join("");
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 16px;color:#1f2937;line-height:1.6}
h1{font-size:22px}li{margin:6px 0}a{color:#1d4ed8;font-weight:600}</style></head>
<body><h1>${esc(title)}</h1><ul>${items}</ul><p><a href="${esc(backHref)}">&larr; Go back to the form</a></p></body></html>`;
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readBody(req, fileFields = []) {
  const type = req.headers.get("content-type") ?? "";
  // The shared form's fetch upload (2.84.0) marks itself with a header: it reads a JSON
  // answer, while a no-JS native post follows a redirect. Both arrive as multipart.
  const fetched = req.headers.get("x-lead-form") === "fetch";
  const native = !type.includes("application/json") && !fetched;
  // A form with a file field (2.84.0) may carry the file on top of the usual fields.
  const max = fileFields.length && type.includes("multipart/form-data") ? MAX_BODY_BYTES + FILE_MAX_BYTES : MAX_BODY_BYTES;
  // Refuse by the declared size before reading anything, then check what actually arrived.
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) return { body: {}, native, tooLarge: declared };
  if (fileFields.length && type.includes("multipart/form-data")) {
    // Bytes, not text: decoding a PDF as UTF-8 would corrupt it.
    const buf = await req.arrayBuffer();
    if (buf.byteLength > max) return { body: {}, native, tooLarge: buf.byteLength };
    const fd = await new Response(buf, { headers: { "content-type": type } }).formData();
    const body = {};
    const files = {};
    for (const [k, v] of fd.entries()) {
      if (typeof v === "string") body[k] = v;
      else if (fileFields.some((f) => f.name === k) && v.size > 0) files[k] = v;
    }
      return { body, files, native: !fetched };
  }
  const text = await req.text();
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_BODY_BYTES) return { body: {}, native, tooLarge: bytes };
  if (!native) return { body: text ? JSON.parse(text) : {}, native };
  let fd;
  if (type.includes("multipart/form-data")) {
    fd = await new Response(text, { headers: { "content-type": type } }).formData();
  } else {
    fd = new URLSearchParams(text);
  }
  const body = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") body[k] = v;
  return { body, native };
}

/**
 * How long the form was open, as the visitor's own device measured it.
 *
 * The 2.6 form sends `_elapsed` — both ends of the measurement on the same clock. Until
 * 2.5 it sent only `_ts`, the device's clock reading at render, which the server
 * subtracted from ITS clock: a phone or PC running a few minutes fast produced a
 * negative time, read as "submitted in under 1.5s", and a real lead was silently
 * dropped with no alert. A page cached from before the upgrade still sends only `_ts`;
 * an implausible result there is treated as unknown, never as too fast.
 */
export function readOpenTime(body) {
  const elapsed = num(body?._elapsed);
  if (elapsed !== null && elapsed >= 0) return { jsRan: true, openMs: elapsed };
  const ts = num(body?._ts);
  if (ts !== null && ts > 0) {
    const open = Date.now() - ts;
    if (open >= MIN_FILL_MS && open <= MAX_PLAUSIBLE_OPEN_MS) return { jsRan: true, openMs: open };
    return { jsRan: true, openMs: null };
  }
  return { jsRan: false, openMs: null };
}

/** The lower-cased host of a URL header value, or "" when absent, "null" or not a URL. */
function hostOf(value) {
  if (!value || value === "null") return "";
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * AUTOMATION. Signals a script produces and a person on our form essentially never does.
 * Any one of them alone is delivered and flagged — each has a rare innocent cause (a
 * privacy tool stripping headers, an extension filling a hidden field). Withheld only
 * when at least one strong signal is backed by a second signal, which no real visitor
 * produces: e.g. sqlmap (referer is the API path + no JavaScript) or a form bot
 * (honeypot filled + no JavaScript).
 *
 * @returns {{ strong: string[], weak: string[], honeypot: string }}
 */
export function automationSignals({ body, headers, allowedOrigins, jsRan, openMs }) {
  const strong = [];
  const weak = [];

  const origin = headers.get("origin") ?? "";
  const referer = headers.get("referer") ?? "";
  const allowed = allowedOrigins ?? [];
  let refererIsApi = false;
  try {
    refererIsApi = referer !== "" && new URL(referer).pathname.startsWith("/api/");
  } catch {
    /* not a URL */
  }
  const originOk = origin !== "" && allowed.some((a) => origin.includes(a));
  const refererOk = referer !== "" && !refererIsApi && allowed.some((a) => referer.includes(a));

  if (!originOk && !refererOk) {
    if (refererIsApi) strong.push(`referer is an API path (${referer.slice(0, 120)})`);
    else if (origin === "" && referer === "") strong.push("no origin or referer header");
    // Present but not ours — a domain missing from allowedOrigins, a new domain at DNS
    // cutover, a translation proxy. Up to 2.5.0 this dropped every lead on a
    // misconfigured site with no alert.
    else weak.push(`origin not in allowedOrigins (origin="${origin.slice(0, 120)}" referer="${referer.slice(0, 120)}")`);
  }

  // A real browser's Origin is the page's own origin, and its Referer is a URL on that same
  // page — so the two hosts always match. A script that writes the headers itself gets
  // them wrong: the November 2026 "product review" bot sent Origin powerconstructioninc.com
  // with Referer www.powerconstructioninc.com/. "null" (a privacy setting, a redirect) and
  // a missing header are not mismatches.
  const originHost = hostOf(origin);
  const refererHost = hostOf(referer);
  if (originHost && refererHost && originHost !== refererHost) {
    strong.push(`origin and referer disagree (origin=${originHost} referer=${refererHost})`);
  }

  // A phone whose area code NANPA has never assigned can't be dialed — it was made up.
  // That bot sent 783, 788, 711 and 900. Only a well-formed 10-digit number is judged
  // here: a short or mistyped one gets its visible message from validation instead.
  const digits = normalizePhone(body.phone);
  if (digits.length === 10 && !/^[01]/.test(digits) && !isAssignedAreaCode(digits)) {
    strong.push(`phone area code ${digits.slice(0, 3)} is not assigned`);
  }

  if (openMs !== null && openMs < MIN_FILL_MS) strong.push(`submitted ${Math.round(openMs)}ms after render`);

  const ua = botUserAgent(headers.get("user-agent") ?? "");
  if (ua) strong.push(`bot user agent (${ua.slice(0, 120)})`);

  const mash = mashedEmail(body.email);
  if (mash) strong.push(`keyboard-mash email (${mash.slice(0, 80)})`);

  const honeypot = str(body.referral_code) || str(body.website);
  if (honeypot) {
    // Edge/Chrome autofill ignores autocomplete="off": JS ran and the form was open a
    // while → a person's browser filled it.
    // But autofill only writes saved profile data (a name, address, company). A honeypot
    // holding the opening of the visitor's own message ("Hi," — Newman's, 2026-11-18) is a
    // bot typing into every box, not a browser (2.55.0).
    const hp = words(honeypot);
    const msg = words(body.message);
    const copiedMessage = hp.length >= 2 && (msg === hp || msg.startsWith(`${hp} `));
    const autofill = !copiedMessage && jsRan && (openMs === null || openMs >= AUTOFILL_MIN_OPEN_MS);
    // 2.82.0: the form saw the browser mark the honeypot :autofill — a person's saved
    // details, so no signal at all and the conversion counts. Phyllis Pedrick, Joe
    // Baskowsky, Manoj Kumar (Power Construction) and Oscar Harris (Alpha Omega) were real
    // customers whose conversions were dropped by the "browser autofill" guess below.
    const markedAutofill = autofill && String(body._hp_autofill ?? "") === "1";
    const note = `honeypot filled (${honeypot.slice(0, 80)})`;
    if (markedAutofill) {
      /* not a signal */
    } else if (autofill) weak.push(`${note} — browser autofill`);
    else strong.push(copiedMessage ? `${note} — copied from the message` : note);
  }

  if (!jsRan) weak.push("no JavaScript (no _elapsed/_ts)");

  return { strong, weak, honeypot };
}

/**
 * Whether the client's Apps Script actually recorded the row. A 200 alone proves
 * nothing: Apps Script answers 200 with {ok:false} when its code throws, and Google
 * answers 200 with a sign-in or error PAGE when the deployment's access changes. Every
 * Roundhouse lead script returns {ok:true}; a plain-text reply from an older script is
 * accepted as long as it isn't a Google error page.
 */
export async function sheetAccepted(res) {
  if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
  const text = (await res.text().catch(() => "")).trim();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (data && typeof data === "object") {
    if (data.ok === false) return { ok: false, detail: `script error: ${String(data.error ?? "").slice(0, 200)}` };
    if (/^(error|fail)/i.test(String(data.result ?? data.status ?? ""))) {
      return { ok: false, detail: `script answered ${JSON.stringify(data).slice(0, 200)}` };
    }
    // The health-check answer: the script received no fields, so no row was written.
    if (data.status === "listening") return { ok: false, detail: "script answered 'listening' — no fields arrived, no row written" };
    return { ok: true, detail: "" };
  }
  if (/<html|<!doctype/i.test(text) && /accounts\.google\.com|ServiceLogin|<title>\s*Error|Script function not found|Exception:|TypeError|ReferenceError|not have permission|unable to open the file/i.test(text)) {
    return { ok: false, detail: `Google returned an error/sign-in page: ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160)}` };
  }
  return { ok: true, detail: "" };
}

function emailHtml(lead, config, opts = {}) {
  const color = config.brandColor || "#10244C";
  const cell = "padding:8px 10px;border:1px solid #e2e8f0;vertical-align:top;";
  const row = (label, value) =>
    `<tr><td style="${cell}font-weight:bold;width:130px;">${esc(label)}</td><td style="${cell}">${value}</td></tr>`;
  const extras = (config.extraFields ?? [])
    .filter((f) => lead[f.name])
    .map((f) => row(f.label || f.name, esc(lead[f.name])))
    .join("");
  // Rows the caller adds below the lead, e.g. the Meta form and ad ids.
  const details = (opts.details ?? []).map(([label, value]) => row(label, esc(value))).join("");
  const sheet = config.leadsSheetUrl
    ? `<p style="margin:24px 0 0;"><a href="${esc(config.leadsSheetUrl)}" style="display:inline-block;background:${esc(color)};color:#fff;padding:12px 22px;font-weight:bold;text-decoration:none;border-radius:6px;">View all leads</a></p>`
    : "";
  const source = !lead.source
    ? "Unknown"
    : /^https?:\/\//i.test(lead.source)
      ? `<a href="${esc(lead.source)}">${esc(lead.source)}</a>`
      : esc(lead.source);
  return `<div style="font-family:Arial,sans-serif;max-width:560px;color:#111827;">
  <h2 style="color:${esc(color)};margin:0 0 16px;">${esc(opts.heading ?? `New lead from the ${config.businessName} website`)}</h2>
  <table style="border-collapse:collapse;width:100%;">
    ${row("Name", esc(lead.name))}
    ${row("Phone", `<a href="tel:+1${esc(lead.phoneDigits)}" style="font-weight:bold;">${esc(lead.phone)}</a>`)}
    ${row("Email", `<a href="mailto:${esc(lead.email)}">${esc(lead.email)}</a>`)}
    ${extras}
    ${row("Message", `<span style="white-space:pre-wrap;">${esc(lead.message)}</span>`)}
    ${row(opts.sourceLabel ?? "Page", source)}
    ${details}
  </table>
  ${sheet}
</div>`;
}

async function deliverToSheet(site, config, lead, leadId) {
  const sheetWebhook = config.sheetWebhook ?? process.env.GOOGLE_SHEET_WEBHOOK;
  if (!sheetWebhook) {
    console.error(`[lead] ${site}: GOOGLE_SHEET_WEBHOOK is not set — lead not written to the sheet`);
    return { ok: false, configured: false, detail: "GOOGLE_SHEET_WEBHOOK not set" };
  }
  try {
    const base = { ...lead, leadId, submittedAt: new Date().toISOString() };
    delete base.phoneDigits;
    // Each client's Apps Script already expects particular keys (and some a GET with
    // query params). sheetPayload/sheetMethod adapt to it, so migrating a site never
    // means editing the client's own sheet script.
    const payload = config.sheetPayload ? config.sheetPayload(base) : base;
    const request =
      config.sheetMethod === "GET"
        ? {
            url: `${sheetWebhook}${sheetWebhook.includes("?") ? "&" : "?"}${new URLSearchParams(
              Object.entries(payload).map(([k, v]) => [k, String(v ?? "")])
            )}`,
            options: { method: "GET" },
          }
        : {
            url: sheetWebhook,
            options: {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            },
          };
    const call = await callAppsScript(request.url, request.options, {
      runTimeoutMs: SHEET_TIMEOUT_MS,
      readTimeoutMs: SHEET_READ_TIMEOUT_MS,
    });
    if (!call.response) {
      // `unread`: the script ran (Google redirects only afterwards) but whether it saved
      // the row is unknown — a script that throws redirects too. Never counted as saved,
      // never reported as failed.
      if (call.unread) console.warn(`[lead] ${site}: sheet unconfirmed — ${call.detail}`);
      else console.error(`[lead] ${site}: sheet did not record the lead — ${call.detail}`);
      return { ok: false, unconfirmed: call.unread, configured: true, detail: call.detail };
    }
    const verdict = await sheetAccepted(call.response);
    if (!verdict.ok) console.error(`[lead] ${site}: sheet did not record the lead — ${verdict.detail}`);
    return { ...verdict, unconfirmed: false, configured: true };
  } catch (err) {
    console.error(`[lead] ${site}: sheet webhook error`, err);
    return { ok: false, configured: true, detail: `request failed: ${String(err?.name === "AbortError" ? "timed out" : err).slice(0, 160)}` };
  }
}

/** Keys handled explicitly in the CRM payload; every other lead field passes through under its own name. */
const GHL_KNOWN_KEYS = new Set(["name", "phone", "email", "message", "source", "service", "address", "phoneDigits"]);

/**
 * The CRM payload (2.73.0) — the spec's WF-01 Website Lead Intake shape. Phone in E.164 so
 * the CRM matches the contact a call or text already created. UTM / GCLID come from the
 * page URL in `source` when it carries them. Flags are never included: they stay in the
 * central log and are never shown to the client.
 */
export function ghlPayload(lead, { site, leadId, test = false, submittedAt = new Date().toISOString() } = {}) {
  const name = String(lead.name ?? "").trim().replace(/\s+/g, " ");
  const space = name.indexOf(" ");
  const digits = lead.phoneDigits || normalizePhone(lead.phone);
  const source = String(lead.source ?? "");
  const facebook = /^Facebook lead form/i.test(source);
  let url = null;
  try {
    if (/^https?:\/\//i.test(source)) url = new URL(source);
  } catch {}
  const param = (k) => url?.searchParams.get(k) ?? "";
  const gclid = param("gclid") || param("gbraid") || param("wbraid");
  const payload = {
    leadId: leadId ?? "",
    site,
    submittedAt,
    firstName: space === -1 ? name : name.slice(0, space),
    lastName: space === -1 ? "" : name.slice(space + 1),
    phone: digits.length === 10 ? `+1${digits}` : String(lead.phone ?? ""),
    email: String(lead.email ?? ""),
    message: String(lead.message ?? ""),
    service: String(lead.service ?? ""),
    address: String(lead.address ?? ""),
    // Matches the CRM's Lead Source dropdown. Facebook instant forms are "Meta"; a website
    // lead that arrived with an ad click id is "Google Ads"; everything else "Website".
    leadSource: facebook ? "Meta" : gclid ? "Google Ads" : "Website",
    source,
    landingPage: url ? `${url.origin}${url.pathname}` : "",
    utmSource: param("utm_source"),
    utmCampaign: param("utm_campaign"),
    gclid,
    test: Boolean(test),
  };
  for (const [k, v] of Object.entries(lead)) {
    if (!GHL_KNOWN_KEYS.has(k) && !(k in payload)) payload[k] = String(v ?? "");
  }
  return payload;
}

async function deliverToGhl(site, config, lead, leadId, test) {
  const url = config.ghlWebhook ?? process.env.GHL_WEBHOOK;
  if (!url) return { ok: false, configured: false, detail: "" };
  try {
    const res = await fetchWithTimeout(
      url,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ghlPayload(lead, { site, leadId, test })) },
      GHL_TIMEOUT_MS
    );
    if (res.ok) return { ok: true, configured: true, detail: "" };
    const text = await res.text().catch(() => "");
    console.error(`[lead] ${site}: CRM webhook answered ${res.status}`, text.slice(0, 200));
    return { ok: false, configured: true, detail: `CRM ${res.status}: ${text.slice(0, 120)}` };
  } catch (err) {
    console.error(`[lead] ${site}: CRM webhook error`, err);
    return { ok: false, configured: true, detail: `request failed: ${String(err?.name === "AbortError" ? "timed out" : err).slice(0, 160)}` };
  }
}

async function deliverByEmail(site, config, lead, emailOpts) {
  const apiKey = config.resendApiKey ?? process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error(`[lead] ${site}: RESEND_API_KEY is not set — lead email not sent`);
    return { ok: false, detail: "RESEND_API_KEY not set" };
  }
  try {
    const res = await fetchWithTimeout(
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: config.from ?? `${config.businessName} Leads <leads@resend.getroundhouse.com>`,
          to: config.recipients,
          ...(lead.email ? { reply_to: lead.email } : {}),
          subject: `${config.subjectPrefix ?? ""}New Lead — ${lead.name || "(no name)"} | ${config.businessName}`,
          html: emailHtml(lead, config, emailOpts),
          ...(emailOpts?.attachments?.length ? { attachments: emailOpts.attachments } : {}),
        }),
      },
      EMAIL_TIMEOUT_MS
    );
    // Success means an id came back — a 401 or an exhausted quota returns an error body,
    // not an exception.
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.id) return { ok: true, detail: "", id: data.id };
    console.error(`[lead] ${site}: Resend rejected send (${res.status})`, JSON.stringify(data));
    return { ok: false, detail: `Resend ${res.status}: ${JSON.stringify(data).slice(0, 160)}` };
  } catch (err) {
    console.error(`[lead] ${site}: Resend send error`, err);
    return { ok: false, detail: `request failed: ${String(err?.name === "AbortError" ? "timed out" : err).slice(0, 160)}` };
  }
}

/**
 * Steps 8–9, shared by handleLead and handleMetaLead: the client sheet and the Resend
 * email in parallel (each counts only on a verified answer), then the central log for
 * flags and any partial failure. The caller has already written the full lead to the
 * Vercel logs (step 7). Never throws.
 *
 * @returns {Promise<{ captured: boolean, sheet: object, email: object, crm: object }>}
 */
export async function deliverLead({ site, config, lead, leadId, record, flags = [], logFields, emailOpts, test }) {
  // 8. Deliver — in parallel, so a slow Apps Script can't eat the email's time. The CRM
  // (when GHL_WEBHOOK is set) rides alongside but never decides whether the lead counts.
  const isTest = test ?? Boolean(config.subjectPrefix);
  const [sheet, email, crm] = await Promise.all([
    deliverToSheet(site, config, lead, leadId),
    deliverByEmail(site, config, lead, emailOpts),
    deliverToGhl(site, config, lead, leadId, isTest),
  ]);

  // 9. Log what happened — after the response where the platform allows, so the
  // visitor never waits on the central log. Delivered rows carry Delivered = Yes.
  // A sheet that ran but couldn't confirm still counts as captured for the visitor
  // (the script finished), but is always logged so someone checks.
  const captured = email.ok || sheet.ok || sheet.unconfirmed;
  const logs = [];
  if (!captured) {
    console.error(`[lead] UNDELIVERED LEAD ${site}`, JSON.stringify(record));
    logs.push(
      logBlocked({
        ...logFields,
        layer: "delivery-failed",
        matched: `sheet: ${sheet.detail} | email: ${email.detail} — recover the lead from this row`,
      })
    );
  } else {
    if (!email.ok) {
      logs.push(
        logBlocked({
          ...logFields,
          layer: "delivered-email-failed",
          matched: sheet.ok
            ? `email failed (${email.detail}) — the client's sheet confirmed the row`
            : `email failed (${email.detail}) — the sheet script ran but its answer couldn't be read: CHECK the client's sheet for this lead`,
        })
      );
    }
    if (email.ok && !sheet.ok && sheet.configured) {
      logs.push(
        logBlocked({
          ...logFields,
          layer: sheet.unconfirmed ? "delivered-sheet-unconfirmed" : "delivered-sheet-failed",
          matched: `${sheet.unconfirmed ? "sheet unconfirmed" : "sheet failed"} (${sheet.detail}) — the email was sent`,
        })
      );
    }
    if (flags.length) {
      logs.push(logBlocked({ ...logFields, layer: "delivered-flagged", matched: flags.join(" | ") }));
    }
  }
  // The CRM failing alone loses nothing: the lead is in the sheet and/or the inbox.
  if (crm.configured && !crm.ok) {
    logs.push(logBlocked({ ...logFields, layer: "delivered-ghl-failed", matched: `${crm.detail} — not in the Roundhouse CRM; add it by hand` }));
  }
  await afterResponse(Promise.all(logs));

  return { captured, sheet, email, crm };
}

/**
 * Resend attachments for the uploaded files. Named from the field label and the lead's
 * name ("Resume - Jane Rivera.pdf"), cleaned to plain characters, never the visitor's
 * own filename.
 */
function emailAttachments(attachments, lead) {
  const clean = (s) => String(s).replace(/[^A-Za-z0-9 ._-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
  return attachments.map(({ field, bytes }) => ({
    filename: `${clean(field.label || field.name) || "Attachment"} - ${clean(lead.name) || "applicant"}.pdf`,
    content: Buffer.from(bytes).toString("base64"),
  }));
}

/**
 * @param {Request} req
 * @param {import("./lead").LeadConfig} config
 * @returns {Promise<Response>}
 */
export async function handleLead(req, config) {
  const {
    site,
    phone: businessPhone,
    allowedOrigins,
    extraFields = [],
    successPath = "/",
    nonLatin = true,
  } = config;

  let native = false;
  let lead = {};
  const monitor = isMonitorRequest(req);

  const fileFields = extraFields.filter((f) => f.file && !f.hidden);

  try {
    const parsed = await readBody(req, fileFields);
    native = parsed.native;
    if (parsed.tooLarge && fileFields.length) {
      // A person can pick a file that's too big (2.84.0): tell them, never withhold.
      const errors = { [fileFields[0].name]: `Please attach a PDF under ${Math.floor(FILE_MAX_BYTES / (1024 * 1024))} MB.` };
      await afterResponse(logBlocked({ site, layer: "validation", matched: `too large: ${parsed.tooLarge} bytes`, req }));
      if (native) return htmlPage("Please fix the following", Object.values(errors), req.headers.get("referer") || "/", 400);
      return json({ ok: false, errors }, 400);
    }
    if (parsed.tooLarge) {
      // No fields are parsed, so there is nothing to show a visitor — and no real form
      // can produce this.
      await afterResponse(logBlocked({ site, layer: "too-large", matched: `${parsed.tooLarge} bytes (max ${MAX_BODY_BYTES})`, req }));
      return native ? redirect(successPath) : json({ ok: true });
    }
    const body = parsed.body ?? {};

    lead = {
      name: str(body.name),
      phone: str(body.phone),
      email: str(body.email),
      message: str(body.message),
      // A native post from a no-JS visitor has no stamped source, so fall back to the
      // page the browser says it came from.
      source: str(body.source) || (native ? req.headers.get("referer") ?? "" : ""),
    };
    // File fields (2.84.0): the file stays out of `lead` — the sheet, logs and CRM get only
    // a description. The visitor's filename is never used (it's free text they control).
    const files = parsed.files ?? {};
    const fileChecks = {};
    const attachments = [];
    for (const f of fileFields) {
      const file = files[f.name];
      if (!file) continue;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const pdf = new TextDecoder().decode(bytes.slice(0, PDF_MAGIC.length)) === PDF_MAGIC;
      fileChecks[f.name] = { name: file.name, size: bytes.byteLength, pdf };
      attachments.push({ field: f, bytes });
    }
    for (const f of extraFields) {
      if (f.file) {
        const c = fileChecks[f.name];
        lead[f.name] = c ? `PDF attached (${Math.max(1, Math.round(c.size / 1024))} KB)` : "";
        continue;
      }
      lead[f.name] = f.checkbox ? (isChecked(body[f.name]) ? "Yes" : "") : str(body[f.name]);
    }
    lead.phoneDigits = normalizePhone(lead.phone);

    const logFields = {
      site,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      message: lead.message,
      source: lead.source,
      req,
    };

    const withhold = async (layer, matched = "") => {
      if (monitor) return json({ ok: true, monitor: { withheld: layer, matched } });
      await afterResponse(logBlocked({ ...logFields, layer, matched }));
      return native ? redirect(successPath) : json({ ok: true });
    };

    // Things a delivered lead is flagged with in the central log. Never shown to the client.
    const flags = [];

    // 1. Posted from another website's page. A browser labels a request made from ANOTHER
    // site "cross-site"; our own form is "same-origin" (or "same-site" across a
    // subdomain). A missing header (Safari before 16.4) is fine.
    if ((req.headers.get("sec-fetch-site") ?? "").toLowerCase() === "cross-site") {
      return withhold("fetch-metadata", "sec-fetch-site: cross-site");
    }

    // 2. Automation signals.
    const { jsRan, openMs } = readOpenTime(body);
    const auto = automationSignals({ body, headers: req.headers, allowedOrigins, jsRan, openMs });
    if (auto.strong.length && auto.strong.length + auto.weak.length >= 2) {
      return withhold("automation", [...auto.strong, ...auto.weak].join(" | "));
    }
    // 2a. A bot or non-browser User-Agent ALONE is withheld (2.82.0, Philip 2026-12-18).
    // Until now it was one strong signal, so it was delivered and flagged — and every one
    // of the 2026-11-19..12-17 cases was a sales pitch: HeadlessChrome (auto-dialer,
    // pay-per-lead, AI-visibility, logo-merch pitches), "Mozilla/5.0" and "…Reach/1.0".
    // No person's browser sends one. The daily monitor drives headless Chromium, so a
    // verified monitor request is exempt.
    if (!monitor && botUserAgent(req.headers.get("user-agent") ?? "")) {
      return withhold("bot-user-agent", [...auto.strong, ...auto.weak].join(" | "));
    }
    flags.push(...auto.strong, ...auto.weak);
    // 2.55.0 (Philip, 2026-11-19): a lead carrying ANY automation signal is still delivered
    // to the client, but no conversion fires for it — no lead id reaches the thank-you
    // page and no Meta CAPI event is sent. A bot that clicked a Google Ads ad and filled
    // the form (Power Construction /lp, 2026-11-15) was counting as a conversion and
    // teaching Smart Bidding to buy more of that traffic. The cost — a real person whose
    // browser autofilled the honeypot isn't counted — is a missed data point, never a
    // lost lead.
    const countConversion = auto.strong.length + auto.weak.length === 0;
    if (!countConversion) flags.push("no conversion fired");

    // 2b. HTML/BBCode link markup in any field — only a link-spam bot writes it. Checked
    // before validation so the bot gets the same silent success, not a list of fixes.
    const markup = findLinkMarkup(
      Object.entries(lead).filter(([k]) => k !== "source").map(([, v]) => v).join(" ")
    );
    if (markup) return withhold("link-markup", markup);

    // 3. Validation — visible, per field.
    const errors = validateLead({ ...lead, ...fileChecks }, extraFields);
    if (Object.keys(errors).length) {
      if (monitor) return json({ ok: false, errors, monitor: { validation: errors } }, 400);
      await afterResponse(
        logBlocked({
          ...logFields,
          layer: "validation",
          matched: Object.entries(errors).map(([k, v]) => `${k}: ${v}`).join(" | "),
        })
      );
      if (native) {
        return htmlPage("Please fix the following", Object.values(errors), lead.source || "/", 400);
      }
      return json({ ok: false, errors }, 400);
    }

    // 4. Content. Cyrillic/Greek, keyword phrases, odd TLDs and gibberish are how real
    // customers sometimes write too — flagged. A confirmed spammer's domain or number is
    // withheld.
    const content = checkContent({
      name: lead.name,
      phone: lead.phoneDigits,
      message: lead.message,
      nonLatin,
      allowMessageUrls: true,
    });
    if (content.blocked) flags.push(`${content.layer}: ${content.reason}`);

    // A known bot template anywhere in a typed field — extra fields included — is withheld.
    const typedText = [lead.name, lead.message, ...extraFields.map((f) => lead[f.name] ?? "")].join("\n");
    const template = findBlockedTemplate(typedText);
    if (template) return withhold("template", template);
    // A bot phrase a real customer could also type: withheld only without JavaScript (2.58.0).
    const noJsTemplate = jsRan ? "" : findBlockedTemplate(typedText, NO_JS_BLOCKED_MESSAGES);
    if (noJsTemplate) return withhold("template", `${noJsTemplate} (no JavaScript)`);

    // SEO / digital-marketing pitches: message and the extra fields a visitor types into.
    // Not the name (a surname), and not hidden or dropdown fields — the site supplies those.
    const typed = [lead.message, ...extraFields.filter((f) => !f.hidden && !f.options).map((f) => lead[f.name] ?? "")];
    const keyword =
      findBlockedKeyword(typed.join("\n")) ||
      // The name too, but only for multi-word phrases — "VAs 4 Hire" arrives as a company name.
      findBlockedKeyword(lead.name, { multiWordOnly: true });
    if (keyword) return withhold("blocked-keyword", keyword);

    const verdict = checkSpam({ name: lead.name, email: lead.email, phone: lead.phone, message: lead.message });
    if (verdict.blocked) {
      if (WITHHELD_CONTENT_RULES.has(verdict.rule)) return withhold(verdict.rule, verdict.reason ?? "");
      flags.push(`${verdict.rule}: ${verdict.reason}`);
    }

    // 4b. No JavaScript (2.59.0, Philip 2026-11-24). The form stamps `_elapsed` when it
    // runs; a script posting straight to /api/contact never loads it. Since 2026-08-31,
    // 109 of 110 no-JavaScript leads delivered to clients were sales pitches or bots (the
    // one exception: a CM&M water-heater customer, 2026-10-03). So it is withheld — but
    // AFTER validation (a person still sees what to fix) and after the template, keyword
    // and blocklist checks (known spam keeps its quiet layer). What reaches this line is
    // logged as "no-javascript", which is NOT in NEVER_URGENT_LAYERS: a row with a real
    // name, a dialable phone and a message sends an immediate alert, so a real customer
    // whose browser didn't run the form can still be rescued the same day.
    if (!jsRan) return withhold("no-javascript", flags.join(" | "));

    // 5. Double-click. Every field is in the key, so a resubmission that corrects the
    // address is delivered rather than swallowed.
    const dupeKey = [
      site,
      lead.phoneDigits,
      lead.name,
      lead.email,
      lead.message.slice(0, 200),
      ...extraFields.map((f) => lead[f.name] ?? ""),
    ].join("|");
    const dupe = isDuplicate(dupeKey);
    if (dupe) {
      if (dupe.countConversion === false) {
        return native ? redirect(successPath) : json({ ok: true, delivered: true, conversion: false });
      }
      return native ? redirect(`${successPath}?lead=${dupe.leadId}`) : json({ ok: true, delivered: true, leadId: dupe.leadId });
    }

    // 5b. Repeat (2.49.0). The client already has an identical lead → withheld. One long
    // message behind rotating names → the third copy on is withheld. See repeat.js.
    const repeat = repeatKeys(
      site,
      [lead.name, lead.phoneDigits, lead.email, lead.message, ...extraFields.map((f) => lead[f.name] ?? "")],
      lead.message
    );
    if (!monitor) {
      const rep = await checkRepeat(repeat);
      if (rep.repeat) return withhold(rep.repeat, rep.matched);
    }

    // 5c. Same sender already delivered to a DIFFERENT client this week (2.82.0) → withheld.
    // See repeat.js.
    const sender = senderKeys({ email: lead.email, phoneDigits: lead.phoneDigits });
    const senderAt = { business: businessId(site, businessPhone), site };
    if (!monitor) {
      const rep = await checkSender(sender, senderAt);
      if (rep.repeat) return withhold(rep.repeat, rep.matched);
    }

    // 6. Rate limit — counted only here, after the checks above, so only submissions
    // that would reach the client count. An office, a property manager or a client
    // testing their own site can pass `limit`; that is flagged, not withheld. Only a
    // flood is withheld. The limiter allows the lead whenever it can't decide.
    if (config.rateLimit !== false && !monitor) {
      const ip = clientIp(req);
      const limit = config.rateLimit?.limit ?? DEFAULT_LIMIT;
      const floodLimit = Math.max(config.rateLimit?.floodLimit ?? DEFAULT_FLOOD_LIMIT, limit);
      const windowMs = (config.rateLimit?.windowMinutes ?? DEFAULT_WINDOW_MS / 60000) * 60000;
      const rl = await checkRateLimit(ip ? `${site}:${ip}` : "", { limit: floodLimit, windowMs });
      const describe = () =>
        `${rl.count} deliverable submissions from ${ip} within ${Math.round(windowMs / 60000)} min (${rl.store})`;
      if (!rl.allowed) return withhold("rate-limit-flood", `${describe()} — flood limit ${floodLimit}`);
      if (rl.count > limit) flags.push(`rate-limit: ${describe()} — over ${limit}`);
    }

    // 7. Record before anything can fail. If the function is killed mid-delivery, the
    // lead still exists in the Vercel runtime logs.
    const leadId = newLeadId();
    const record = { leadId, ...lead };
    delete record.phoneDigits;
    console.log(`[lead] ${monitor ? "MONITOR" : "RECEIVED"} ${site}`, JSON.stringify({ ...record, flags }));

    if (monitor) {
      const sheetConfigured = Boolean(config.sheetWebhook ?? process.env.GOOGLE_SHEET_WEBHOOK);
      const email = await deliverByEmail(
        site,
        { ...config, recipients: [MONITOR_EMAIL_SINK], subjectPrefix: "[MONITOR] " },
        lead,
        attachments.length ? { attachments: emailAttachments(attachments, lead) } : undefined
      );
      return json({
        ok: true,
        delivered: false,
        monitor: {
          flags,
          email: email.ok ? "sent" : email.detail,
          emailId: email.id ?? "",
          sheetConfigured,
          blockedLogConfigured: Boolean(process.env.BLOCKED_LOG_WEBHOOK),
          clientRecipients: (config.recipients ?? []).length,
        },
      });
    }

    // 8–9. Deliver and log.
    const emailOpts = attachments.length ? { attachments: emailAttachments(attachments, lead) } : undefined;
    const { captured } = await deliverLead({ site, config, lead, leadId, record, flags, logFields, emailOpts });

    if (!captured) {
      const msg = deliveryFailedMessage(businessPhone);
      return native
        ? htmlPage("We couldn't send your request", [msg], lead.source || "/", 500)
        : json({ ok: false, error: msg }, 500);
    }

    // Remembered only once the lead is actually captured, so a visitor retrying after a
    // failed delivery is delivered again rather than told it already went through.
    recent.set(dupeKey, { at: Date.now(), leadId, countConversion });
    await recordDelivered(repeat);
    await recordSender(sender, senderAt);

    // 10. Meta Conversions API (2.53.0) — only a site whose form is a Facebook/Instagram ad
    // destination sets metaCapi. One server-side Lead with event_id = leadId, deduplicated
    // against the thank-you page's browser Pixel Lead. After the response; never throws.
    if (config.metaCapi && countConversion) {
      await afterResponse(
        sendMetaLead({
          config: config.metaCapi,
          lead,
          leadId,
          site,
          ip: clientIp(req),
          userAgent: req.headers.get("user-agent") ?? "",
          cookieHeader: req.headers.get("cookie") ?? "",
        })
      );
    }

    if (!countConversion) {
      return native ? redirect(successPath) : json({ ok: true, delivered: true, conversion: false });
    }
    return native
      ? redirect(`${successPath}?lead=${leadId}`)
      : json({ ok: true, delivered: true, leadId });
  } catch (err) {
    console.error(`[lead] ${site}: unhandled error`, err, JSON.stringify(lead));
    const msg = deliveryFailedMessage(businessPhone);
    return native
      ? htmlPage("We couldn't send your request", [msg], "/", 500)
      : json({ ok: false, error: msg }, 500);
  }
}

export { STANDARD_FIELDS };
export default handleLead;
