# @roundhouse/spam-filter

Shared contact-form spam filter for Roundhouse client sites. One list, every client.

## v2: the whole contact form (use this for every site)

Since 2.0.0 the package also holds the **entire** lead pipeline, so no site carries its
own copy of form or route logic. Per-site copies drifted, and real leads were lost in
the gaps between them.

| Import | What it is |
|---|---|
| `@roundhouse/spam-filter/form` | `<LeadForm>` — the client form. Visible per-field messages, time token in a ref, off-screen honeypot, conversions only on `delivered`. |
| `@roundhouse/spam-filter/lead` | `handleLead(req, config)` — the whole API route. |
| `@roundhouse/spam-filter/validate` | The field rules and messages, shared by both. |
| `@roundhouse/spam-filter/env` | `checkLeadEnv()` — fails a production build with no delivery settings. |
| `@roundhouse/spam-filter/conversion` | `<LeadConversion onLead>` — on the thank-you page: fires conversions once per delivered lead (`?lead=` id → Ads `transaction_id`), never on a bare visit. |

**Thank-you page (standard, 2026-09-16):** pass `thankYouPath="/thank-you"` to `<LeadForm>`.
Only a delivered lead is sent there, as `/thank-you?lead=<id>`; blocked spam keeps the
in-place `success`. The thank-you page renders `<LeadConversion onLead={…}>` with the site's
GA events and Google Ads conversion (`transaction_id: leadId`), leads with a prominent call
button, is `noindex`, and is not in the sitemap. Never fire a conversion on a bare page load.

**Bot-flagged leads don't count (2.55.0, Philip 2026-11-19):** a lead delivered with ANY
automation signal (honeypot filled — autofill included — no JavaScript, too fast, foreign
origin, bot user agent, …) still reaches the client, but the server answers
`{ delivered: true, conversion: false }` with no lead id. The form sends it to the bare
thank-you page, so no Google Ads / GA / Meta conversion fires; no Meta CAPI event is sent.
The central log row ends with "no conversion fired". 2.56.0 adds a keyboard-mash sender address
(6+ letters, no vowel, no digit before the @ — `hdfjjvg@gmail.com`) as a strong bot
signal, and the repeat guard now ignores numbers in the message, so a bot that writes
its rotating phone into one template is withheld from the third copy. Bots clicking ads and filling the form
were being counted as conversions and training Smart Bidding toward them.

**Rules (Philip, 2026-09-16):** name, phone, email and message are all required. Phone
must be exactly 10 US digits (a leading 1 is dropped), and a number that can never be a
person's gets a visible message (2.45.0): an N11, 555 or 900 area code, an exchange starting
0 or 1, or the 555-0100–0199 block reserved for films. Message max 600 characters; one
link allowed in the message (2.10.0 — two or more get a visible message), none in the name. Every mistake a person can make gets a specific
visible message. No "Unverified" subject line.

**When in doubt, deliver it (2.6.0, Philip 2026-09-16).** A real lead silently withheld
costs a client a job; a spam email costs them a delete. So `handleLead` **withholds**
(silent success, full row in the central log) only what a customer can't produce:

- an oversized body, or `Sec-Fetch-Site: cross-site`
- a blocklisted email domain or phone number (confirmed repeat spammers), or a blocklisted site (`BLOCKED_SITES`) or number written into the name or message
- a blocklisted sender name (`BLOCKED_NAMES`, 2.34.0) in the name field — whole words in order, case/punctuation ignored, also run together: `hame walls` (Philip, 2026-10-28). `bangeshop.com` is on the email-domain list (2.35.0), so it is withheld as a sender or when mentioned; `elokons.com` likewise (2.36.0), `renaissancedatalabs.com` (2.37.0), `ovbq.com` (2.38.0) `trygeobit.com` (2.39.0) `estudiantes.areandina.edu.co` (2.40.0), `fronvia.com` (2.41.0), `kenvix.online` (2.43.0), `clarimart.com` (2.44.0), `heylending.com` (2.46.0), `engelsbergpartners.com` (2.47.0), `hiberchat.com` (2.48.0) `generation-freedom.org` (2.50.0), `porchlightsites.com` (2.51.0); `contractorsranked.com` is on `BLOCKED_SITES` (2.39.0). Single spammer addresses on free mail go on `BLOCKED_EMAILS` (2.39.0, Gmail dots and "+tags" ignored): `joannariggs3@gmail.com`, withheld as sender or when written in. Full names only, never a lone first or last name
- a `BLOCKED_KEYWORDS` term in the message or a typed extra field (2.13.0): `seo`, `digital marketing`, `vas 4 hire`, `virtual assistant(s)`, `wikipedia`, `free b2b data` (2.15.0), `freelance writer(s)` (2.26.0), `true review` (2.27.0, also "TrueReview"), `fine touch marketing` (2.30.0), `ai receptionist` (2.33.0, was a flag), `united marketing` (2.44.0, United Marketing LLC — with or without "LLC", also "UnitedMarketing"). Multi-word terms also match run together ("VAs4Hire") and are checked in the name; single words like `seo` never are (Seo is a surname)
- a known bot template phrase (`BLOCKED_MESSAGES`, 2.12.0) **anywhere** in the name, message or an extra field, whatever else is written — e.g. "I would like more information. Please contact me by email". A deliberate exception to deliver-when-in-doubt (Philip, 2026-09-21)
- a `NO_JS_BLOCKED_MESSAGES` phrase (2.58.0) when the form's JavaScript didn't run — a bot phrase a real customer could also type, so it is withheld only from a script posting straight to the endpoint: "I would like to schedule a consultation. Please call me at" (Newman's, 2026-11-23). With JavaScript it is delivered as normal
- **no JavaScript** (2.59.0, Philip 2026-11-24) — the form never stamped `_elapsed`, so a script posted straight to `/api/contact`. Since 2026-08-31, 109 of 110 delivered no-JS leads were pitches or bots. Checked AFTER validation (a person still sees what to fix) and after the template/keyword/blocklist rules (known spam keeps its quiet layer). Logged as `no-javascript`, which DOES send an urgent alert when the row has a real name, a dialable phone and a message — that is how a real customer whose browser didn't run the form gets rescued
- HTML/BBCode link markup (`<a href=`, `[url=`, `[link=`) in any field (2.10.0) — link-spam bots paste it, people don't
- a flood: over 30 deliverable submissions from one IP in 10 minutes
- **two automation signals together**, at least one strong — strong: honeypot filled
  without autofill, submitted under 1.5s, no Origin/Referer at all, Referer is an
  `/api/` path, Origin and Referer naming different hosts (2.45.0 — a browser never
  does; a script forging headers does), a phone area code NANPA has never assigned
  (2.45.0, `area-codes.js`; refresh with `node scripts/update-area-codes.mjs`);
  supporting: no JavaScript, foreign origin, autofilled honeypot. Each strong signal
  alone is delivered and flagged, so a customer on a brand-new overlay still gets through

Everything else that used to block is **delivered to the client and flagged**
(`delivered-flagged` row, never shown to the client, never an urgent alert): keyword
phrases, odd TLDs, gibberish, Cyrillic/Greek, a foreign origin (a domain missing from
`allowedOrigins`), a single timing or honeypot signal, more than 5 leads
from one IP. Review the flagged rows to tune the rules.

Timing is measured on the visitor's own device (`_elapsed`). Until 2.6.0 the server
compared the device's clock to its own, so a phone or PC running a few minutes fast
looked like an instant bot and the lead was dropped with no alert.

**Site setup** — see power-construction-website for the reference implementation:

```ts
// next.config.ts
import { checkLeadEnv } from "@roundhouse/spam-filter/env";
checkLeadEnv();
const nextConfig = { transpilePackages: ["@roundhouse/spam-filter"], /* … */ };

// app/api/contact/route.ts
import { handleLead, type LeadConfig } from "@roundhouse/spam-filter/lead";
const LEAD_CONFIG: LeadConfig = { site, businessName, phone, allowedOrigins, recipients,
  leadsSheetUrl, brandColor, extraFields, successPath };
export const maxDuration = 60; // Apps Script can take 10s+ to answer
export function POST(req: Request) { return handleLead(req, LEAD_CONFIG); }

// app/components/LeadForm.tsx — a thin wrapper: labels, classNames, success notice,
// and onDelivered(leadId) firing the site's GA / Google Ads conversion.
```

Order inside `handleLead`: size / cross-site → automation signals → validation (visible)
→ content (blocklist withheld, the rest flagged) → double-click guard → rate limit →
**full lead written to the Vercel logs** → client sheet and Resend email **in parallel**
→ central log rows for flags and partial failures.

**Repeat guard (2.49.0, `repeat.js`).** Each delivered lead is remembered for 30 days per
site. A lead identical to one already delivered (every field; case and spacing ignored)
is withheld as `repeat-lead` — the client already has it. A message of 60+ characters
already delivered twice with other contact details is withheld from the third copy on
as `repeat-message`, so a visitor correcting their phone is still delivered. Neither
alerts. Upstash Redis when connected (exact across instances); otherwise in-memory per
warm instance. The daily monitor is never checked or recorded.

**2.82.0 (Philip, 2026-12-18), after reviewing the pitches delivered 2026-11-09..12-17:**

- **Same sender, different client → `repeat-sender`, withheld.** An email or 10-digit
  phone already DELIVERED to one client is withheld at any OTHER client for 7 days. A
  client is its business phone (`config.phone`), so Alpha Omega's or IrriGators' two sites
  count as one. Roundhouse's own @getroundhouse.com addresses and the monitor's
  (512) 555-1212 are exempt. **Needs one Upstash Redis database whose
  `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are set on EVERY site's Vercel
  project** — without it the check only sees its own server's memory, so it can never see
  another site. Accepted cost: a real person contacting two of our clients in one week
  reaches only the first. Not urgent.
- **Bot or non-browser User-Agent alone → `bot-user-agent`, withheld.** HeadlessChrome,
  HTTP libraries, "…bot/", and any User-Agent naming no browser engine (a bare
  `Mozilla/5.0`, `SunriseTranscriptionReach/1.0`). An empty User-Agent is not judged. The
  verified daily monitor (headless Chromium) is exempt. Not urgent.
- **Honeypot filled by the browser's own autofill → no signal at all.** The form sends
  `_hp_autofill: 1` when the browser marked the honeypot `:autofill`, which a bot typing
  into it never triggers. Those leads are now delivered unflagged and their conversion
  counts (real Power Construction and Alpha Omega customers were losing conversions to
  the "browser autofill" guess, which still applies when the mark is absent).

Delivery only counts on a verified answer: the sheet must not answer `{ok:false}`, a
Google sign-in/error page, or the `listening` health check (Apps Script returns all of
those with HTTP 200); the email must return a Resend `id`. Central log rows:

| Layer | Meaning | Urgent |
|---|---|---|
| `delivered-flagged` | Delivered; carries the flags | never |
| `delivered-sheet-failed` | Delivered by email; the sheet didn't record it | no |
| `delivered-email-failed` | In the client's sheet only; the email failed | **yes** |
| `delivery-failed` | Neither — visitor told to call; this row is the lead | **yes** |

`logBlocked` writes the full row to the console first and logs `ROW NOT RECORDED` when the
central script doesn't answer `{ok:true}`, so a withheld lead is recoverable from the
Vercel runtime logs even while the central sheet is broken. `npm test` covers every path
with the network stubbed.

**A site gets a change here only when its `package-lock.json` is bumped.** The rollout
workflow does that for every site on each merge to `main`; see "Rolling out an update".

Every rule was derived from real spam across Alpha Omega, Newmans, and Indiana Flow —
not guessed. `test.js` holds those real submissions plus real paying customers, so
changes can be validated against both.

## File uploads — PDF only (2.84.0)

A form that needs a file (a careers résumé) declares it as an extra field:

```ts
extraFields: [{ name: "resume", label: "Resume", file: "pdf" }]
```

- **PDF only.** Checked by name in the browser and by the file's first bytes (`%PDF-`) on
  the server, so a renamed .docx or .exe is refused with a visible message.
- **Required** like every visible field. **4 MB max** (Vercel refuses bodies over 4.5 MB).
- The file is **emailed to the client as an attachment** named `Resume - <Name>.pdf` —
  never the visitor's own filename. The sheet, CRM and logs get only `PDF attached (120 KB)`.
- The form posts `multipart/form-data` (with an `X-Lead-Form: fetch` header) only when it
  has a file field; every other site's form still posts JSON, unchanged.

## Install

```bash
npm install github:RoundhouseTEAM/roundhouse-spam-filter
```

## Use

The package covers **layers 3, 4 and 5** of the standard five. The route still owns
the honeypot (1) and the time token (2).

```ts
import { checkOrigin, checkContent, checkSpam, logBlocked } from "@roundhouse/spam-filter";

const SITE = "newmans-plumbing";

// Declare this ABOVE the first check that uses it — a `const` arrow is in the
// temporal dead zone before its declaration, which would throw on every block.
const reject = async (layer: string, matched = "") => {
  await logBlocked({ site: SITE, layer, matched, name, email, phone, message, source, req });
  return NextResponse.json({ ok: true });   // or the site's 303 redirect
};

// Layer 3 — ALWAYS keep ".vercel.app" in the allowlist.
const origin = checkOrigin({
  origin: req.headers.get("origin") ?? "",
  referer: req.headers.get("referer") ?? "",
  allowed: ["newmansplumbingservice.com", "localhost", ".vercel.app"],
});
if (!origin.ok) return reject("origin", origin.reason);

// Layer 4
const content = checkContent({ name, phone, message });
if (content.blocked) return reject(content.layer, content.reason);

// Layer 5
const verdict = checkSpam({ name, email, phone, message });
if (verdict.blocked) return reject(verdict.rule, verdict.reason);
```

`await` the reject — on serverless a fire-and-forget fetch is killed the moment the
response is sent, so the row is never written.

Because **every rejection path returns a fake success**, a form can never be verified
by submitting it and seeing "thanks". Confirm a real email arrived, or read the
Vercel runtime logs.

## Facebook / Instagram lead forms — `meta-lead` (2.24.0)

Meta never emails instant-form leads; they sit in the Page's Leads Center. `handleMetaLead`
is a webhook that turns each one into an ordinary lead and sends it down **the same delivery
path** as the contact form (`deliverLead` in lead.js): full lead in the Vercel logs first,
then the client sheet + Resend email in parallel, then the central log for flags and partial
failures. Subject "New Lead — Name | Business"; the email shows Source "Facebook lead form ·
form … · ad …" plus the ad name, campaign, platform and Meta lead id.

```ts
// app/api/meta-lead/route.ts — config only; reuse the contact route's LEAD_CONFIG
import { handleMetaLead, type MetaLeadConfig } from "@roundhouse/spam-filter/meta-lead";
import { LEAD_CONFIG } from "../contact/route"; // or a shared app/lib module
export const runtime = "nodejs";
export const maxDuration = 60;
const META_CONFIG: MetaLeadConfig = {
  ...LEAD_CONFIG,
  // Question key (or its text) → lead field. Everything unmapped, ZIP included, becomes a
  // "Question: answer" line in the message, so the client's sheet columns hold it all.
  metaFields: { what_do_you_need_help_with: "service" },
  // Delivered AND flagged — never withheld.
  metaFlagAnswers: { is_this_for_your_home: ["No, a business"] },
};
export const GET = (req: Request) => handleMetaLead(req, META_CONFIG);  // verify handshake
export const POST = (req: Request) => handleMetaLead(req, META_CONFIG); // leads
```

Env vars (Production + Preview): `META_APP_SECRET` (app → Settings → Basic), `META_VERIFY_TOKEN`
(any long random string, typed into the app's Webhooks settings too), `META_LEAD_TOKEN`
(system-user token — or the Page token it yields from `GET /{page-id}?fields=access_token`, but
prefer the system-user token: on George The Plumbing Doctor (2026-12-09) the Page token read
Meta test leads yet got Graph error 100/33 on every real ad lead, and the system-user token the reverse.
Since 2.74.0 a refused fetch is retried once with the Page token META_LEAD_TOKEN yields, so with the
system-user token both kinds are read —
with `leads_retrieval`, `pages_manage_metadata`, `pages_show_list`, `pages_read_engagement`,
`pages_manage_ads`, `ads_management`; the system user also needs access in the Page's Leads
Access Manager), `META_PAGE_ID` (the client's Page id — leads for any other Page are
skipped, because one Meta app has ONE webhook URL for every Page it's subscribed to).
`checkLeadEnv(META_LEAD_ENV_VARS)` in next.config makes a production build fail without them.

**Multiple-choice answers (2.68.0).** Meta returns a choice as the option's key (`when_needed_2`,
`within_15_days`), not the words the person tapped. The handler reads the form's questions once
per instance per hour (`GET /{form_id}?fields=questions`, same token) and swaps each key for its
label. If the form can't be read, the lead is still delivered with the raw key.

**When in doubt, deliver it** applies in full:

| Situation | Result |
|---|---|
| Normal lead | Delivered |
| A flagged answer ("No, a business"), a phone that isn't 10 digits, a blank answer | Delivered + `delivered-flagged` |
| Lead Ads Testing Tool dummy data | Delivered + flagged "Meta test lead" |
| Signature doesn't verify, lead fetches fine | Delivered + flagged (a wrong `META_APP_SECRET` can't drop leads) |
| Signature doesn't verify AND the lead id can't be read | 403, `meta-signature` row (not from Meta) |
| Lead can't be fetched (token, permission, Graph down) | `meta-fetch-failed` row — **always urgent**, with every id to find it in Leads Center; 500 so Meta retries |
| Sheet and email both fail | `delivery-failed` (urgent), 500 so Meta retries |
| Blocklisted email domain/phone, bot template, `BLOCKED_KEYWORDS`, link markup | Withheld, logged in full (same rules as the form) |
| Lead for another Page | Skipped, `meta-other-page` row |

Meta retries a webhook that doesn't get a 200; a lead already captured on the warm instance
is not sent twice. Automation signals, origin, honeypot and per-IP limits don't apply — the
request is Meta's server, not a browser. No conversions fire (Meta counts its own leads).

**Verify with Meta's Lead Ads Testing Tool** (developers.facebook.com/tools/lead-ads-testing),
then confirm the email and the sheet row actually arrived — or read `[lead] RECEIVED … (Facebook
lead form)` in the Vercel logs. A 200 alone proves nothing.

### One webhook for every client — `meta-router` (2.54.0)

Our Meta app (AHNC Ads Tool, 1086636537290889) has ONE Page webhook URL. It points at the
central router project **`roundhouse-meta-router`** (repo `RoundhouseTEAM/roundhouse-meta-router`),
which forwards each lead to the right site's `/api/meta-lead/` by `page_id`. The site still
fetches and delivers the lead itself. The router project is config only:

```ts
import { routeMetaLead } from "@roundhouse/spam-filter/meta-router";
const ROUTES = { "<page id>": "https://clientdomain.com/api/meta-lead/" };
export const GET = (req: Request) => routeMetaLead(req, { routes: ROUTES });
export const POST = (req: Request) => routeMetaLead(req, { routes: ROUTES });
```

- One site in a webhook → the original bytes + Meta's signature go through untouched.
  A body mixing Pages is split and re-signed with the app secret, but only if Meta's
  signature verified.
- A site answering non-2xx or unreachable → `meta-forward-failed` (**urgent**), 500 so Meta retries.
- A Page with no route → `meta-unrouted` (**urgent**) with the leadgen/form/ad ids; 200.
- **Already-delivered leads are skipped (2.75.0).** With `deliveredStore`, the router
  remembers every leadgen id a site answered 2xx for and drops it from any later webhook:
  Meta's retries and our own replays never reach the client twice. Found on George's first
  real lead (Pat Kennedy, 2026-12-09): it failed for hours, was replayed after the fix, then
  Meta's next retry delivered it again — the site's in-memory guard was wiped by a redeploy.
  A lead is remembered only after a 2xx, and a store error or a 3s timeout forwards the lead.
  The router uses `blobDeliveredStore()` from `@roundhouse/spam-filter/lead-store-blob`
  (Vercel Blob, private, one `meta-leads/delivered/<id>.json` per lead with no personal
  data; needs `BLOB_READ_WRITE_TOKEN` and `@vercel/blob` in the router project). To resend a
  lead on purpose, delete its blob first.

  ```ts
  import { blobDeliveredStore } from "@roundhouse/spam-filter/lead-store-blob";
  const store = blobDeliveredStore();
  export const POST = (req: Request) => routeMetaLead(req, { routes: ROUTES, deliveredStore: store });
  ```

**Adding a client to Facebook lead forms:** add `/api/meta-lead` to the site (copy Simply
Plumbing's route), set its four `META_` env vars, deploy, add its Page id → URL to the
router's `ROUTES` and deploy the router, subscribe the Page to the app
(`POST /{page-id}/subscribed_apps?subscribed_fields=leadgen` with the Page token), then
send a test lead (`POST /{form-id}/test_leads`). Never point the app's webhook at a site.

## Facebook / Instagram ad landing pages — Meta Pixel + Conversions API (2.53.0)

For a page that is the destination of Facebook/Instagram ads (never a Google Ads page —
each ad platform gets its own landing page and its own thank-you page):

- **Server:** give that page's route its own `LeadConfig` with `metaCapi`. Each DELIVERED
  lead sends one server-side `Lead` with `event_id` = the lead id: hashed email, phone,
  first/last name and ZIP, plus IP, user agent, `_fbp` and `_fbc` (or `fbclid` from the page
  address). Withheld, duplicate and monitor submissions never send. It runs after the
  response and never throws; failures log `[meta-capi] FAILED` in the Vercel logs.
  Env: `META_PIXEL_ID` (or `NEXT_PUBLIC_META_PIXEL_ID`), `META_CAPI_TOKEN`, and
  `META_TEST_EVENT_CODE` while testing in Events Manager (remove it before launch).
- **Thank-you page:** `<LeadConversion onLead={(id) => fireMetaLead(id)} />` fires the browser
  Pixel `Lead` with `eventID` = the same id, so Meta keeps one of the two.
- **Call taps:** `trackMetaContact()` fires Meta's `Contact` event.
- **ZIP:** an extra field with `format: "zip"` must be 5 digits (ZIP+4 accepted), with a
  visible message otherwise, and renders as a numeric input.

```ts
import { fireMetaLead, trackMetaContact } from "@roundhouse/spam-filter/conversion";
const FB_CONFIG: LeadConfig = { ...LEAD_CONFIG, extraFields: [...], metaCapi: { userData: { st: "hi", country: "us" } } };
```

## Roundhouse CRM — every delivered lead as a contact + New Lead card (2.73.0)

Set `GHL_WEBHOOK` on a site's Vercel project (Production + Preview) to the **Inbound Webhook
URL of WF-01 Website Lead Intake** in that client's Roundhouse CRM sub-account (snapshot
"Roundhouse Plumber Snapshot 1.0"). Every lead the package delivers — site forms AND Facebook
lead forms through `meta-lead` — is then posted there in parallel with the sheet and email.
No site code changes (`ghlWebhook` in the config overrides the env var). Unset = no CRM delivery.

- Only delivered leads. Withheld and monitor leads never reach the CRM. Flags are never sent.
- The CRM never decides whether a lead counts. A refusal or 10 s timeout logs
  `delivered-ghl-failed` (Delivered = Yes, not urgent): the lead is in the sheet/inbox,
  add it to the CRM by hand.
- Payload: `leadId, site, submittedAt, firstName, lastName, phone (E.164), email, message,
  service, address, leadSource ("Meta" | "Google Ads" | "Website"), source, landingPage,
  utmSource, utmCampaign, gclid, test`, plus every other extra field under its own name.
  `test` is true when the site has a `subjectPrefix` or the lead is a Meta Lead Ads Testing
  Tool lead, so WF-01 tags it `test-lead` and stops.
- Turn on for a client: copy WF-01's webhook URL → `GHL_WEBHOOK` → bump the site's lockfile
  → deploy → send one real lead and confirm the contact, note and card in the CRM (a
  "thanks" or a 200 proves nothing — check the CRM).

## Daily monitor, spike alerts and bounce alerts (2.7.0)

- **End-to-end test lead.** `monitor/check.mjs` (GitHub Action, 12:00 UTC) submits one valid
  lead per `"e2e": true` site through the real form in a real browser, with header
  `x-roundhouse-monitor: $LEAD_MONITOR_SECRET`. `handleLead` runs every check, then emails
  `delivered@resend.dev` instead of the client, skips the client sheet and central log, and
  returns `delivered:false` + a `monitor` report. The run fails on a withheld, flagged or
  unemailed lead, or missing delivery env vars. **Set `LEAD_MONITOR_SECRET` on a site's Vercel
  project before giving it `"e2e": true`** — without it the monitor's lead is a REAL lead.
  It does not write the client's sheet, so a broken client sheet script is caught by the
  spike alert on `delivered-sheet-failed` instead.
- **Spike alerts** (Apps Script v7): one email when `delivered-flagged` reaches 10 rows on a
  site in a day, or `delivered-sheet-failed` / `delivered-email-failed` / `delivery-failed`
  reach 10 (sheet failures: 3). Bot floods never trigger it.
- **Bounce alerts:** Resend webhook (`email.bounced`, `email.complained`) →
  `https://roundhouse-cms.vercel.app/api/resend-webhook` (verifies the signature with
  `RESEND_WEBHOOK_SECRET`) → the central log script → an urgent row + immediate email.

## Calling Apps Script (2.8.0)

Apps Script runs the script first, then answers with a 302 to its output. From Vercel the
run takes 20–30s and following the redirect was seen to hang, so `apps-script.js` times
the run and the read separately (`redirect: "manual"`). A 302 proves the script ran; only
`{ok:true}` in the output proves it succeeded. Ran-but-unreadable is **unconfirmed**
(`delivered-sheet-unconfirmed`), never "failed". Central-log rows are written after the
response via Vercel's `waitUntil`, so a visitor never waits on the log.

## Where blocked submissions go, and who hears about it

`logBlocked()` writes one row to the central Roundhouse **Blocked Submissions** sheet
— never a tab in the client's own leads sheet. Clients should not see spam noise, and
one shared log is the only way a portfolio-wide false-positive pattern is visible.

**`logBlocked()` never sends email.** On 2026-09-08 a sqlmap scanner hit Indiana
Flow's `/api/contact` 66 times in 19 minutes; all 66 were blocked correctly and all 66
sent a Resend alert, which put the account over its limit. Blocked-alerts and real
customer lead emails shared one Resend account, so anyone with a shell script could
take out lead delivery for every client at once.

Alerting now lives in the Apps Script behind the sheet
(`docs/blocked-log-apps-script.gs`). It sends on Google Workspace's own quota, and
because it can see the whole log it can rate-limit itself — which a serverless route
never could:

| | |
|---|---|
| **Immediate** | Only rows flagged `urgent`: a block that still has a real name, a dialable phone and an actual message — a lead worth rescuing today. Capped at 3 per site per day. |
| **Daily digest** | One email each morning covering everything else, grouped by site and rule. Nothing to report means no email. |

Set `BLOCKED_LOG_WEBHOOK` to the script's `/exec` URL — ideally as a Vercel
team-level shared variable so it covers every project at once. With no webhook set it
degrades to `console.warn` only, so it is safe to deploy before the sheet exists.

## Rules, in order

1. **Email domain** — confirmed spam senders (`bizbuydave.com`, `vettedvas.com`, …) — withheld
2. **Email TLD** — `.bid`, `.xyz`, `.top`, `.click`, `.loan` — flagged
3. **Phone** — repeat offenders who rotate names but reuse a number — withheld
4. **Keywords** — phrase match on name + message, word-boundary aware — flagged
5. **Gibberish** — long unbroken letter+digit tokens like `NAEWTRER365118NEYHRTGE` — flagged

Keywords are matched against **name and message only** — never phone or email, since
a company name inside an email address would cause false positives.

Text is normalized before matching (curly quotes → straight, dashes, whitespace).
Real spam in the data used `’` and `“ ”`; without this, phrases silently miss.

## Adding a term — read this first

The expensive failure is a **false positive**: a real customer silently dropped.
That costs a job. A spam message getting through costs an email.

These all appear in **real paying leads** and must never be added:

| Never block | Because |
|---|---|
| `video` | "sewer snake video", "camera inspection with video report" |
| `website` | "I saw your website" |
| `business` | "my business has a clogged drain" |
| `scope of work` | Used in a real federal contract inquiry (Hickam AFB) |
| `google` | Customers mention finding you on Google |
| `marketing` alone | Too broad — use the longer phrases instead |

**Exception (Philip, 2026-09-22, extended 2026-09-23, 2026-09-25, 2026-10-20, 2026-10-21 2026-10-26 and 2026-11-05):** `BLOCKED_KEYWORDS` — `seo`,
`digital marketing`, `vas 4 hire`, `virtual assistant`, `virtual assistants`, `wikipedia`,
`free b2b data` (also "FreeB2BData"), `freelance writer`, `freelance writers`, `true review` (also "TrueReview"), `fine touch marketing`, `united marketing` — are
**withheld**, not flagged. Whole words in the message and typed extra fields; multi-word
terms also match run together and are checked in the name, single words never are
(Seo is a surname). Philip's call: these pitches are never a client's lead.

Prefer **multi-word phrases** over single words, and prefer the **domain list** over
keywords when a sender is clearly a known spammer — it is exact and has no false-positive risk.

After any edit:

```bash
npm test
```

25 real cases must stay green. If a change breaks a MUST_PASS case, the term is too broad.

## Rolling out an update

**Every update goes to every site, automatically (Philip, 2026-11-27).** Client sites pin
this package by resolved git commit in `package-lock.json`, so a push here reaches no
site until each lockfile is bumped. A fix once sat live on only 2 of 9 sites for 8 days.

So on every merge to `main`, `.github/workflows/rollout.yml` runs `npm test` and then
`scripts/rollout.mjs`, which bumps the lockfile in every site repo and commits it to that
repo's default branch. Vercel deploys each one on push. The repos are listed in
`scripts/rollout-repos.json`. Code search also finds any other repo in those owners that
depends on the package, bumps it, and says to add it to the list. Only the
`@roundhouse/spam-filter` entry changes, the same two lines a hand bump changes. A repo
that pins a ref in `package.json` (`#v2.40.0`) is left alone. The job fails (and GitHub
emails) if any site could not be bumped; the run summary lists every repo.

Setup, once: add a repository secret `ROLLOUT_TOKEN` with Contents read/write on every
site repo. A fine-grained token covers one owner, so the RoundhouseDM repos need a second
secret, `ROLLOUT_TOKEN_ROUNDHOUSEDM` (or use one classic token with `repo` scope).
Actions → "Roll out to every site" → Run workflow re-runs it by hand; it defaults to a dry
run that only reports what it would bump.

New site: add its repo to `scripts/rollout-repos.json` and its pages to
`monitor/sites.json`. Confirm a site with `grep roundhouse-spam-filter package-lock.json`
— the commit hash there is what actually deploys.

## Testing

```bash
npm test
```

Three suites: the keyword rules against 46 real submissions (spam *and* real paying
customers), the blocked-submission recorder, and the Apps Script — which is loaded
into a stubbed Google runtime and driven through the 2026-09-08 flood, the per-site
cap and the digest. That last suite matters because the script's failure mode is
silence: if it breaks, nobody is told about a wrongly blocked lead.
