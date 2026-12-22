/**
 * Tests for lead.js — the shared server handler. Network calls (client sheet, Resend,
 * central blocked log) are stubbed, so nothing real is sent. Run with: npm test
 */
import assert from "node:assert/strict";
import { handleLead, MAX_BODY_BYTES } from "./lead.js";
import { _resetRateLimitMemory } from "./ratelimit.js";
import { _resetRepeatMemory } from "./repeat.js";
import { MESSAGES } from "./validate.js";

// ── Stubs ────────────────────────────────────────────────────────
const calls = { sheet: [], email: [], blocked: [] };
let sheetStatus = 200;
let sheetBody = JSON.stringify({ ok: true });
let outputBehaviour = "ok"; // "ok" | "error" | "hang"
let emailBehaviour = "ok"; // "ok" | "reject" | "throw"
let crmBehaviour = "ok"; // "ok" | "reject" | "throw"
let redisBehaviour = "ok"; // "ok" | "down"
let redisCount = 0;
const redisRepeat = new Map(); // repeat-guard keys (2.49.0)
const redisSender = new Map(); // cross-client sender keys (2.82.0)

process.env.GOOGLE_SHEET_WEBHOOK = "https://sheet.test/exec";
process.env.RESEND_API_KEY = "re_test";
process.env.BLOCKED_LOG_WEBHOOK = "https://blocked.test/exec";

globalThis.fetch = async (url, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : {};
  if (url === "https://sheet.test/exec") {
    calls.sheet.push(body);
    return new Response(sheetBody, { status: sheetStatus });
  }
  if (url.startsWith("https://sheet.test/exec?")) {
    calls.sheet.push({ method: options.method, query: Object.fromEntries(new URL(url).searchParams) });
    return new Response(sheetBody, { status: sheetStatus });
  }
  // Real Apps Script behaviour: run, then 302 to the output page.
  if (url.startsWith("https://script.test/exec")) {
    calls.sheet.push(body);
    if (options.redirect !== "manual") throw new Error("Apps Script must be called with redirect: manual");
    return new Response(null, { status: 302, headers: { location: "https://output.test/echo" } });
  }
  if (url === "https://output.test/echo") {
    if (outputBehaviour === "hang") {
      return new Promise((_, reject) => options.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    }
    return new Response(outputBehaviour === "error" ? JSON.stringify({ ok: false, error: "TypeError" }) : JSON.stringify({ ok: true }), { status: 200 });
  }
  if (url === "https://api.resend.com/emails") {
    calls.email.push(body);
    if (emailBehaviour === "throw") throw new Error("network down");
    if (emailBehaviour === "reject") {
      return new Response(JSON.stringify({ name: "daily_quota_exceeded" }), { status: 429 });
    }
    return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
  }
  if (url === "https://redis.test/pipeline" && Array.isArray(body) && String(body[0]?.[1]).startsWith("rh:lead-") && !String(body[0]?.[1]).startsWith("rh:lead-rate")) {
    calls.redisRepeat = (calls.redisRepeat ?? 0) + 1;
    if (redisBehaviour === "down") return new Response("oops", { status: 500 });
    return new Response(JSON.stringify(body.map(([cmd, key]) => {
      if (cmd === "GET") return { result: redisRepeat.has(key) ? String(redisRepeat.get(key)) : null };
      if (cmd === "INCR") { redisRepeat.set(key, (redisRepeat.get(key) ?? 0) + 1); return { result: redisRepeat.get(key) }; }
      return { result: 1 };
    })), { status: 200 });
  }
  if (url === "https://redis.test/pipeline" && Array.isArray(body) && String(body[0]?.[1]).startsWith("rh:sender:")) {
    // The cross-client sender store (2.82.0): one hash per sender, business → {site, at}.
    calls.redisSender = (calls.redisSender ?? 0) + 1;
    if (redisBehaviour === "down") return new Response("oops", { status: 500 });
    return new Response(JSON.stringify(body.map(([cmd, key, field, value]) => {
      if (cmd === "HGETALL") return { result: Object.entries(redisSender.get(key) ?? {}).flat() };
      if (cmd === "HSET") { redisSender.set(key, { ...(redisSender.get(key) ?? {}), [field]: value }); return { result: 1 }; }
      return { result: 1 };
    })), { status: 200 });
  }
  if (url === "https://redis.test/pipeline") {
    calls.redis = (calls.redis ?? 0) + 1;
    if (redisBehaviour === "down") return new Response("oops", { status: 500 });
    redisCount += 1;
    return new Response(JSON.stringify([{ result: redisCount }, { result: 1 }]), { status: 200 });
  }
  if (url.startsWith("https://graph.facebook.com/")) {
    (calls.meta ??= []).push(body);
    return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
  }
  if (url === "https://crm.test/hook") {
    (calls.crm ??= []).push(body);
    if (crmBehaviour === "throw") throw new Error("network down");
    if (crmBehaviour === "reject") return new Response("bad", { status: 500 });
    return new Response(JSON.stringify({ status: "Success: request sent to trigger execution server" }), { status: 200 });
  }
  if (url === "https://blocked.test/exec") {
    calls.blocked.push(body);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }
  throw new Error(`unexpected fetch ${url}`);
};

// Keep test output readable — the handler logs failures on purpose. Captured so tests can
// assert what reached the Vercel logs.
const quiet = { warn: console.warn, error: console.error, log: console.log };
const consoleLines = [];
const capture = (...args) => consoleLines.push(args.map(String).join(" "));
console.warn = capture;
console.error = capture;
console.log = capture;

const CONFIG = {
  site: "test-site",
  businessName: "Test Plumbing",
  phone: "(512) 555-2199",
  allowedOrigins: ["testplumbing.com", "localhost", ".vercel.app"],
  recipients: ["owner@testplumbing.com"],
  leadsSheetUrl: "https://docs.google.com/spreadsheets/d/x/edit",
  extraFields: [{ name: "address", label: "Address" }],
  successPath: "/thank-you",
};

let seq = 0;
function goodLead(overrides = {}) {
  seq++;
  return {
    name: "Jane Rivera",
    phone: "(512) 555-2100",
    email: "jane@example.com",
    // Unique per test so the double-click guard doesn't merge separate tests.
    message: `Water heater leaking, case ${seq}`,
    address: "12 Main St",
    source: "https://www.testplumbing.com/contact",
    _elapsed: 10_000,
    ...overrides,
  };
}

function jsonReq(body, headers = {}) {
  return new Request("https://www.testplumbing.com/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://www.testplumbing.com", ...headers },
    body: JSON.stringify(body),
  });
}

function nativeReq(fields, headers = {}) {
  return new Request("https://www.testplumbing.com/api/contact", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      referer: "https://www.testplumbing.com/contact",
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

function reset() {
  _resetRateLimitMemory();
  _resetRepeatMemory();
  redisRepeat.clear();
  calls.redisRepeat = 0;
  redisSender.clear();
  calls.redisSender = 0;
  redisCount = 0;
  redisBehaviour = "ok";
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  calls.sheet.length = 0;
  calls.email.length = 0;
  calls.blocked.length = 0;
  sheetStatus = 200;
  sheetBody = JSON.stringify({ ok: true });
  outputBehaviour = "ok";
  emailBehaviour = "ok";
  crmBehaviour = "ok";
  calls.crm = [];
  consoleLines.length = 0;
}

let passed = 0;
async function test(label, fn) {
  reset();
  try {
    await fn();
    passed++;
  } catch (err) {
    quiet.error(`FAIL: ${label}`);
    throw err;
  }
}

// ── Delivery ─────────────────────────────────────────────────────
await test("a good lead is delivered: sheet, email, delivered flag, leadId", async () => {
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.delivered, true);
  assert.ok(data.leadId);
  assert.equal(calls.sheet.length, 1);
  assert.equal(calls.sheet[0].address, "12 Main St");
  assert.equal(calls.sheet[0].leadId, data.leadId);
  assert.equal(calls.email.length, 1);
  assert.deepEqual(calls.email[0].to, ["owner@testplumbing.com"]);
  assert.equal(calls.email[0].reply_to, "jane@example.com");
  assert.ok(!calls.email[0].subject.includes("Unverified"), "no Unverified subject");
  assert.equal(calls.blocked.length, 0, "a clean lead writes nothing to the blocked log");
});

await test("sheet and email are sent in parallel — a slow sheet doesn't delay the email", async () => {
  const started = [];
  const real = globalThis.fetch;
  let releaseSheet;
  globalThis.fetch = async (url, o) => {
    if (url.includes("sheet")) {
      started.push("sheet");
      await new Promise((r) => (releaseSheet = r));
    }
    if (url.includes("resend")) {
      started.push("email");
      releaseSheet?.();
    }
    return real(url, o);
  };
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  globalThis.fetch = real;
  assert.equal((await res.json()).delivered, true);
  assert.deepEqual(started, ["sheet", "email"], "email started while the sheet was still pending");
});

await test("the full lead is written to the Vercel logs BEFORE delivery is attempted", async () => {
  const real = globalThis.fetch;
  let loggedFirst = false;
  globalThis.fetch = async (url, o) => {
    if (url.includes("sheet") || url.includes("resend")) {
      loggedFirst ||= consoleLines.some((l) => l.includes("[lead] RECEIVED") && l.includes("Jane Rivera"));
    }
    return real(url, o);
  };
  await handleLead(jsonReq(goodLead()), CONFIG);
  globalThis.fetch = real;
  assert.ok(loggedFirst);
});

await test("email HTML escapes visitor input", async () => {
  await handleLead(jsonReq(goodLead({ message: "<script>alert(1)</script> leak" })), CONFIG);
  assert.ok(!calls.email[0].html.includes("<script>"));
  assert.ok(calls.email[0].html.includes("&lt;script&gt;"));
});

// ── Withheld (only what a customer can't produce) ────────────────
for (const [label, body, headers, layer] of [
  ["blocklisted phone", goodLead({ phone: "307-207-6448" }), {}, "phone"],
  ["blocklisted email domain", goodLead({ email: "sam@vettedvas.com" }), {}, "email-domain"],
  ["bangeshop.com sender address (Philip, 2026-10-28)", goodLead({ email: "sales@bangeshop.com" }), {}, "email-domain"],
  ["bangeshop.com mentioned in the message", goodLead({ message: "Great deals at https://www.BangeShop.com/sale" }), {}, "mention"],
  ["elokons.com sender address (Integrated Plumbing, 2026-10-28)", goodLead({ email: "info@elokons.com" }), {}, "email-domain"],
  ["elokons.com mentioned in the message", goodLead({ message: "Visit www.Elokons.com today" }), {}, "mention"],
  ["renaissancedatalabs.com sender address (Philip, 2026-10-30)", goodLead({ email: "team@renaissancedatalabs.com" }), {}, "email-domain"],
  ["renaissancedatalabs.com mentioned in the message", goodLead({ message: "Book a demo at www.RenaissanceDataLabs.com" }), {}, "mention"],
  ["ovbq.com sender address (Philip, 2026-10-30)", goodLead({ email: "info@ovbq.com" }), {}, "email-domain"],
  ["ovbq.com mentioned in the message", goodLead({ message: "Details at www.OVBQ.com" }), {}, "mention"],
  ["trygeobit.com sender address (Philip, 2026-11-02)", goodLead({ email: "hello@trygeobit.com" }), {}, "email-domain"],
  ["trygeobit.com mentioned in the message", goodLead({ message: "Try us at https://TryGeobit.com" }), {}, "mention"],
  ["estudiantes.areandina.edu.co sender address (Philip, 2026-11-02)", goodLead({ email: "maria.lopez@Estudiantes.Areandina.edu.co" }), {}, "email-domain"],
  ["estudiantes.areandina.edu.co mentioned in the message", goodLead({ message: "Write to me at estudiantes.areandina.edu.co" }), {}, "mention"],
  ["fronvia.com sender address (Philip, 2026-11-02)", goodLead({ email: "team@Fronvia.com" }), {}, "email-domain"],
  ["fronvia.com mentioned in the message", goodLead({ message: "See more at https://www.fronvia.com/offer" }), {}, "mention"],
  ["kenvix.online sender address (Philip, 2026-11-03)", goodLead({ email: "hello@Kenvix.online" }), {}, "email-domain"],
  ["kenvix.online mentioned in the message", goodLead({ message: "Grow your business at https://www.kenvix.online/plans" }), {}, "mention"],
  ["kenvix.online mentioned in the name", goodLead({ name: "Sam from kenvix.online" }), {}, "mention"],
  ["clarimart.com sender address (Philip, 2026-11-05)", goodLead({ email: "sales@ClariMart.com" }), {}, "email-domain"],
  ["clarimart.com mentioned in the message", goodLead({ message: "Check out https://www.clarimart.com/deals" }), {}, "mention"],
  ["heylending.com sender address (Philip, 2026-11-09)", goodLead({ email: "rep@HeyLending.com" }), {}, "email-domain"],
  ["heylending.com mentioned in the message", goodLead({ message: "Apply in minutes at www.heylending.com/apply" }), {}, "mention"],
  ["engelsbergpartners.com sender address (Philip, 2026-11-09)", goodLead({ email: "partner@EngelsbergPartners.com" }), {}, "email-domain"],
  ["engelsbergpartners.com mentioned in the message", goodLead({ message: "Reply to me at info@engelsbergpartners.com" }), {}, "mention"],
  ["hiberchat.com sender address (Philip, 2026-11-09)", goodLead({ email: "hello@HiberChat.com" }), {}, "email-domain"],
  ["hiberchat.com mentioned in the message", goodLead({ message: "Try our chat widget at https://hiberchat.com" }), {}, "mention"],
  ["generation-freedom.org sender address (Philip, 2026-11-10)", goodLead({ email: "info@Generation-Freedom.org" }), {}, "email-domain"],
  ["generation-freedom.org mentioned in the message", goodLead({ message: "Learn more at https://www.generation-freedom.org/apply" }), {}, "mention"],
  ["porchlightsites.com sender address (Philip, 2026-11-19)", goodLead({ email: "hello@PorchlightSites.com" }), {}, "email-domain"],
  ["porchlightsites.com mentioned in the message", goodLead({ message: "See our work at https://www.porchlightsites.com" }), {}, "mention"],
  ["contractorsranked.com mentioned in the message (Philip, 2026-11-02)", goodLead({ message: "You're listed on www.ContractorsRanked.com - claim it" }), {}, "mention"],
  ["blocked address joannariggs3@gmail.com (Philip, 2026-11-02)", goodLead({ email: "JoannaRiggs3@gmail.com" }), {}, "email-address"],
  ["blocked gmail address with dots and a +tag", goodLead({ email: "joanna.riggs3+leads@gmail.com" }), {}, "email-address"],
  ["blocked address written into the message", goodLead({ message: "Email me at joannariggs3@gmail.com" }), {}, "mention"],
  ["blocklisted name: Hame Walls (Philip, 2026-10-28)", goodLead({ name: "Hame Walls" }), {}, "blocked-name"],
  // Philip, 2026-11-19 — the delivered-flagged spam from 2026-11-15..19, as logged.
  ["bot template: Hayson Mike (Irrigators, 2026-11-19)", goodLead({ name: "Hayson Mike", message: "Hello, I’m interested in your services. Please feel free to reach me via email haysonmike767@gmail.com\nThank you" }), {}, "template"],
  ["bot template: Brenda Andewson (Power Construction /lp from Google Ads, 2026-11-15)", goodLead({ name: "Brenda Andewson", message: "Hello, I’m interested in your services. Please feel free to reach me via email brendaandewson1@gmail.com \nThank you" }), {}, "template"],
  ["tillerco.co subdomain sender (Adair, 2026-11-18)", goodLead({ email: "barbaragreen66@team.tillerco.co" }), {}, "email-domain"],
  ["blocklisted name: Jo Riggs on a new address (Power Construction, 2026-11-17)", goodLead({ name: "Jo Riggs", email: "joriggsvideo2@gmail.com" }), {}, "blocked-name"],
  ["Jo Riggs video template under another name", goodLead({ name: "Jo", message: "Hi, I just visited your site and wondered if you'd ever thought about having an engaging video to explain what you do?" }), {}, "template"],
  ["veraforma.fit mentioned (Andrews, 2026-11-18)", goodLead({ message: "Details: https://veraforma.fit/employers/" }), {}, "mention"],
  ["redesign mockup (Irrigators, 2026-11-16)", goodLead({ message: "So I went ahead and created a quick redesign mockup for you. Its completely free." }), {}, "blocked-keyword"],
  ["provenancedatalabs.com sender (Daniel Hartley, Power Construction 2026-11-20)", goodLead({ name: "Daniel Hartley", email: "daniel.hartley@provenancedatalabs.com" }), {}, "email-domain"],
  ["robot-footage pitch reworded, from gmail (Power Construction, 2026-11-20)", goodLead({ email: "dh@gmail.com", message: "AI labs building robots are paying businesses each month for first-person video of their people at work. The rate is $10 per accepted hour." }), {}, "blocked-keyword"],
  // Philip, 2026-11-20 — the next batch.
  ["robot pitch from medici55.com (Andrews)", goodLead({ email: "elena.rossi@medici55.com" }), {}, "email-domain"],
  ["robot pitch from getfairhavendata.com (Adair)", goodLead({ email: "sarah.mitchell@getfairhavendata.com" }), {}, "email-domain"],
  ["robot pitch from whitmoredatapartners.com (Power Construction, Andrews)", goodLead({ email: "info@whitmoredatapartners.com" }), {}, "email-domain"],
  ["robot pitch's phone on a fresh domain", goodLead({ phone: "(267) 489-2720", email: "x@brandnewdata.com" }), {}, "phone"],
  ["free demo site on getlivedemo.com, from gmail (Master Pro)", goodLead({ email: "t@gmail.com", message: "I built you a site. https://master-pro-plumber.getlivedemo.com Have a look." }), {}, "mention"],
  ["verconai.com sender (Alpha Omega)", goodLead({ email: "tiago@verconai.com" }), {}, "email-domain"],
  ["business-broker pitch from gmail (CM&M)", goodLead({ email: "b@gmail.com", message: "Currently, it is an excellent time to sell a business in your industry!" }), {}, "blocked-keyword"],
  // Philip, 2026-11-25 — Ridgepoint broker pitch (Andrews), delivered with no flags.
  ["ridgepointba.com sender (Andrews, 2026-11-25)", goodLead({ name: "Tom Green", email: "info@ridgepointba.com" }), {}, "email-domain"],
  ["Ridgepoint phone on a gmail address", goodLead({ phone: "(516) 842-9665", email: "tg@gmail.com" }), {}, "phone"],
  ["confidential business valuation, from gmail", goodLead({ email: "t@gmail.com", message: "We help owners sell their businesses and offer a free, confidential business valuation." }), {}, "blocked-keyword"],
  ["what your business could sell for, from gmail", goodLead({ email: "t@gmail.com", message: "Find out what your business could sell for. Request an estimate here." }), {}, "blocked-keyword"],
  // Philip, 2026-11-27 — DataPallas BI-software pitch (CM&M), delivered with no flags.
  ["c.datapallas.com sender (CM&M, 2026-11-27)", goodLead({ name: "DataPallas Team", email: "contact-zk7hs@c.datapallas.com" }), {}, "email-domain"],
  ["datapallas.com written in, from gmail", goodLead({ email: "d@gmail.com", message: "We build DataPallas (datapallas.com). Open to a short call?" }), {}, "mention"],
  ["DataPallas phone on a gmail address", goodLead({ phone: "(737) 213-4820", email: "d@gmail.com" }), {}, "phone"],
  ["report bursting / open-source BI, from gmail", goodLead({ email: "d@gmail.com", message: "A free and open-source BI platform with pixel-perfect reports and report bursting." }), {}, "blocked-keyword"],
  // Philip, 2026-11-27 — paid link-placement pitch (Proverbs), delivered with no flags.
  ["yournewsagent.com.au sender (Proverbs, 2026-11-27)", goodLead({ name: "Tina Smith", email: "tina@yournewsagent.com.au" }), {}, "email-domain"],
  ["link-placement phone with a leading 1, on gmail", goodLead({ phone: "12494494100", email: "t@gmail.com" }), {}, "phone"],
  ["contextual mentions on niche-relevant sites, from gmail", goodLead({ email: "t@gmail.com", message: "We help brands earn contextual mentions on niche-relevant sites." }), {}, "blocked-keyword"],
  ["similar placements, from gmail", goodLead({ email: "t@gmail.com", message: "Would you like to get similar placements on other relevant websites?" }), {}, "blocked-keyword"],
  // Philip, 2026-11-28 — three pitches delivered with no flags on 2.64.0.
  ["bitwisebuilt.com sender (Alpha Omega, 2026-11-28)", goodLead({ name: "Anthony Williams", email: "anthony.williams@bitwisebuilt.com" }), {}, "email-domain"],
  ["website pitch wording, from gmail", goodLead({ email: "a@gmail.com", message: "I noticed your contact page lists two different office hours, so visitors may drop off. We build sites to turn visitors into customers and run them end to end. Want me to send over the demo? Anthony, BitwiseBuilt" }), {}, "blocked-keyword"],
  ["BitwiseBuilt as the company name", goodLead({ name: "Anthony - BitwiseBuilt", email: "a@gmail.com" }), {}, "blocked-keyword"],
  ["domain-sale sender (Newman's, 2026-11-28)", goodLead({ name: "Sterling Mark", email: "m.sterling.pro@gmail.com" }), {}, "email-address"],
  ["domain-sale phone with +1, on another gmail", goodLead({ phone: "+1 (913) 507-0687", email: "s@gmail.com" }), {}, "phone"],
  ["exact-match domain wording, from gmail", goodLead({ email: "s@gmail.com", message: "I'm reaching out to offer EmergencyPlumberVirginia.com for acquisition. It's a clean, exact-match domain. Would you be interested in acquiring this domain?" }), {}, "blocked-keyword"],
  ["casino sender (Andrews, 2026-11-28)", goodLead({ name: "Emma Wilson", email: "elmercornett15@gmail.com" }), {}, "email-address"],
  ["goodies-up-for-grabs bot line, another link", goodLead({ email: "e@gmail.com", message: "Lots of goodies are up for grabs-> https://example-casino.net" }), {}, "template"],
  // Philip, 2026-11-29 — Ascend AI software pitch (2 Brothers), delivered with no flags on 2.65.0.
  ["ascendaisoftwaresolutions.com sender (2 Brothers, 2026-11-29)", goodLead({ name: "Nico Cooper", email: "sales@ascendaisoftwaresolutions.com" }), {}, "email-domain"],
  ["Ascend phone on a gmail address", goodLead({ phone: "(279) 279-6964", email: "n@gmail.com" }), {}, "phone"],
  ["Ascend wording, from gmail", goodLead({ email: "n@gmail.com", message: "Hi, Nico with Ascend in Sacramento. Quick question for your office: what's the best way to reach you after hours, and how fast do you usually get back to web inquiries? Not a service request." }), {}, "blocked-keyword"],
  // Philip, 2026-12-02 — three pitches delivered with no flags on 2.66.0.
  ["Vimlesh Kumar gmail (IrriGators + CM&M, 2026-12-02)", goodLead({ name: "Vimlesh Kumar", email: "vimleshkumar.team@gmail.com" }), {}, "email-address"],
  ["Vimlesh phone on another gmail", goodLead({ phone: "7019976600", email: "v@gmail.com" }), {}, "phone"],
  ["Vimlesh name on another gmail", goodLead({ name: "Vimlesh Kumar", email: "v@gmail.com" }), {}, "blocked-name"],
  ["Vimlesh wording, from gmail", goodLead({ email: "v@gmail.com", message: "Hi CM&M Plumbing team, I reviewed your local search visibility in Round Rock. Right now, CM&M Plumbing is ranking around position 27 on Google for Plumber in Round Rock. Traffic is splitting between traditional Google Maps and AI engines like ChatGPT. Currently, the structure of cmmplumbing[.]com prevents these AI tools from citing you as a recommended local Plumber. We optimize websites to rank across both Google and AI platforms. Are you open to a quick chat about this setup?" }), {}, "blocked-keyword"],
  ["Peter Tachetto gmail (IrriGators, 2026-12-02)", goodLead({ name: "Peter Tachetto", email: "petertachetto@gmail.com" }), {}, "email-address"],
  ["Peter Tachetto wording, from gmail", goodLead({ email: "p@gmail.com", message: "I will be direct! I reviewed your website and see some serious potential to present your brand in a better light, generate more traffic, and get more conversions! Would love to set up some time to share my findings with you." }), {}, "blocked-keyword"],
  ["agenticone.io sender (Dam Plumber, 2026-12-02)", goodLead({ name: "Joseph", email: "requests@agenticone.io" }), {}, "email-domain"],
  ["agenticone phone on a gmail address", goodLead({ phone: "(949) 396-4455", email: "j@gmail.com" }), {}, "phone"],
  ["agenticone wording, from gmail", goodLead({ email: "j@gmail.com", message: "Hi The Dam Plumber, Google is starting to call local plumbers on behalf of potential customers to refer them business. To confirm your business is set up to receive these calls, please call for your free readiness assessment." }), {}, "blocked-keyword"],
  // Philip, 2026-12-07 — Calder Funding pitch (Make It Drain), delivered with no flags on 2.68.0.
  ["Calder Funding pitch as sent (Make It Drain, 2026-12-07)", goodLead({ name: "Lisa Ruiz", phone: "(716) 385-5541", email: "lisaruiz20@team.plainviewalliance.co", message: "Hi,\n\nMy family office is looking for one plumber to partner with this year, and you came up because you do pipe repair.\n\nNot a pitch, just seeing if it's worth a conversation. Who's the right person to talk to about it?\n\nThanks,\nLisa — Calder Funding\n(716) 385-5541" }), {}, "blocked-keyword"],
  ["team.<new domain>.co sender, ordinary message", goodLead({ email: "Ryan.G.Edwards@Team.ValeMewsGroup.co" }), {}, "email-domain"],
  ["Calder phone on a gmail address", goodLead({ phone: "(716) 385-5541", email: "l@gmail.com" }), {}, "phone"],
  ["Calder Funding in the message, from gmail", goodLead({ email: "l@gmail.com", message: "Is it worth a conversation? Lisa — Calder Funding" }), {}, "blocked-keyword"],
  ["family-office wording, from gmail", goodLead({ email: "l@gmail.com", message: "My family office is looking for one plumber to partner with this year." }), {}, "blocked-keyword"],
  // Philip, 2026-12-07 — seoleads.me website-audit pitch (Dam Plumber), delivered on 2.69.0.
  ["seoleads pitch as sent (Dam Plumber, 2026-12-07)", goodLead({ name: "Amanda", phone: "726 610 5395", email: "amanda@seoleads.me", message: "Why your website has so many issues? -I Just checked your website and found a lot of errors several issues can I send you an audit and solutions that could quickly enhance your local online visibility completely free of cost. \nMay I forward it tomorrow morning?\n Sincerely\nAmanda Anderson" }), {}, "blocked-keyword"],
  ["seoleads.me sender, ordinary message", goodLead({ email: "amanda@seoleads.me" }), {}, "email-domain"],
  ["seoleads phone on a gmail address", goodLead({ phone: "(726) 610-5395", email: "a@gmail.com" }), {}, "phone"],
  ["seoleads visibility wording, from gmail", goodLead({ email: "a@gmail.com", message: "We can quickly enhance your local online visibility." }), {}, "blocked-keyword"],
  ["seoleads audit wording, from gmail", goodLead({ email: "a@gmail.com", message: "Can I send you an audit and solutions?" }), {}, "blocked-keyword"],
  ["seoleads errors wording, from gmail", goodLead({ email: "a@gmail.com", message: "I just checked your website and found a lot of errors." }), {}, "blocked-keyword"],
  // Philip, 2026-12-08 — generic services-inquiry template (Alpha Omega), delivered unflagged on 2.70.0.
  ["northfinancials inquiry as sent (Alpha Omega, 2026-12-08)", goodLead({ name: "Janna North", phone: "(510) 275-6331", email: "janna@northfinancials.net", message: "Dear Sir/Madam,\n\nI am reaching out to inquire about the services your company offers. I would appreciate it if you could provide me with further information regarding your available services, service packages, pricing, and any relevant requirements or procedures for getting started.\n\nI would appreciate your response at your earliest convenience and look forward to learning more about your services and the possibility of working with your company.\n\nThank you for your time and assistance.\n\nKind regards,\n\nJanna North" }), {}, "blocked-keyword"],
  ["northfinancials.net sender, ordinary message", goodLead({ email: "janna@northfinancials.net" }), {}, "email-domain"],
  ["northfinancials phone on a gmail address", goodLead({ phone: "(510) 275-6331", email: "j@gmail.com" }), {}, "phone"],
  ["northfinancials wording, from gmail", goodLead({ email: "j@gmail.com", message: "Please send pricing and any relevant requirements or procedures for getting started." }), {}, "blocked-keyword"],
  // Philip, 2026-12-09 — three pitches delivered unflagged on 2.71.0.
  ["HedgeStone broker pitch as sent (Andrews, 2026-12-09)", goodLead({ name: "Adam Frick", phone: "(815) 863-8090", email: "adamfrick.tradessales@gmail.com", message: "Hi Andrews Plumbing,\n\nI represent buyers acquiring electrical, HVAC, and plumbing businesses in Indiana. If you've ever considered selling, I'd welcome a brief, confidential conversation. When are you available to speak?\n\nAll the best,\n\nAdam Frick\nBusiness Advisor, HedgeStone" }), {}, "blocked-keyword"],
  ["HedgeStone gmail address, ordinary message", goodLead({ email: "adamfrick.tradessales@gmail.com" }), {}, "email-address"],
  ["HedgeStone phone on another gmail", goodLead({ phone: "(815) 863-8090", email: "a@gmail.com" }), {}, "phone"],
  ["HedgeStone wording, from gmail", goodLead({ email: "a@gmail.com", message: "I represent buyers acquiring plumbing businesses in your area." }), {}, "blocked-keyword"],
  ["HedgeStone name in signature, from gmail", goodLead({ email: "a@gmail.com", message: "Happy to talk. Adam, Business Advisor, HedgeStone" }), {}, "blocked-keyword"],
  ["VectorCall Pro pitch as sent (Alpha Omega, 2026-12-09)", goodLead({ name: "Brian Harris", phone: "1-855-500-6469", email: "vectorcallpro.outreach@gmail.com", message: "Hi, I'm Brian with VectorCall Pro. What you have now is a digital billboard \u2014 it shows your name and that's all it does. We provide a revenue capture and new customer generation system that works 24/7, turning your website visitors into paying customers \u2014 and it builds your Google reviews for you. See it live: https://vectorcallpro.com/go/ \u2014 give Anna ten minutes. Or call me at 1-855-500-6469. \u2014 Brian Harris, VectorCall Pro" }), {}, "blocked-keyword"],
  ["VectorCall Pro gmail address, ordinary message", goodLead({ email: "vectorcallpro.outreach@gmail.com" }), {}, "email-address"],
  ["VectorCall Pro phone on another gmail", goodLead({ phone: "1-855-500-6469", email: "b@gmail.com" }), {}, "phone"],
  ["vectorcallpro.com mentioned", goodLead({ email: "b@gmail.com", message: "See it live at vectorcallpro.com" }), {}, "blocked-keyword"],
  ["VectorCallPro run together, from gmail", goodLead({ email: "b@gmail.com", message: "Brian from VectorCallPro here." }), {}, "blocked-keyword"],
  ["Token Bandit pitch as sent (IrriGators, 2026-12-09)", goodLead({ name: "Marcus Ellison", phone: "305-720-7894", email: "marcus@tokenbanditstudio.com", message: "not sure who reads these, but you have great reviews on google so I built a new website for your business. we host it and handle any changes you want month to month, and you get 30 days to try it. if it's not for you, the site is yours to keep and you owe us nothing. Is it worth a quick call to go over it?" }), {}, "blocked-keyword"],
  ["tokenbanditstudio.com sender, ordinary message", goodLead({ email: "marcus@tokenbanditstudio.com" }), {}, "email-domain"],
  ["Token Bandit phone on another gmail", goodLead({ phone: "305-720-7894", email: "m@gmail.com" }), {}, "phone"],
  ["Token Bandit wording, from gmail", goodLead({ email: "m@gmail.com", message: "You have great reviews so I built a new website for your business." }), {}, "blocked-keyword"],
  // Philip, 2026-12-10 — Steady Books bookkeeping pitch (Simply Plumbing), delivered unflagged.
  ["Steady Books pitch as sent (Simply Plumbing, 2026-12-10)", goodLead({ name: "Christine Young", phone: "(631) 485-0708", email: "christine.young@tr.ivybrow.co", message: "Hi, quick one \u2014 do you guys still do drain cleaning?\n\nThanks,\nChristine\n(631) 485-0708\n\nP.S. Asking because a partner of mine at Steady Books Partners looks over the books for plumbers and helps owners tighten cash flow and cut taxes so more stays in your pocket (you keep your current CPA). Worth a quick chat?" }), {}, "blocked-keyword"],
  ["SteadyBooksPartners run together, from gmail", goodLead({ email: "c@gmail.com", message: "My partner at SteadyBooksPartners can help." }), {}, "blocked-keyword"],
  ["Steady Books wording without the name, from gmail", goodLead({ email: "c@gmail.com", message: "A partner of mine looks over the books for plumbers. You keep your current CPA." }), {}, "blocked-keyword"],
  // Philip, 2026-12-11 — toplineleads.co referral pitch (Gomez Landscaping), delivered unflagged on 2.76.0.
  ["toplineleads pitch as sent (Gomez, 2026-12-11)", goodLead({ name: "Terry L", phone: "9284212323", email: "terry@toplineleads.co", message: "Not a project request, a quick note for the owner: Hello, We are looking for the right commercial landscaping partner for clients who are looking for help with landscape construction and enhancements. Quick question before we make any introductions: are you taking on new clients right now?" }), {}, "email-domain"],
  ["toplineleads.co sender, ordinary message", goodLead({ email: "terry@toplineleads.co" }), {}, "email-domain"],
  ["vicecitybet.net mentioned", goodLead({ email: "e@gmail.com", message: "Check https://vicecitybet.net for bonuses" }), {}, "mention"],
  // Philip, 2026-11-27 — Google review-removal pitch (Indiana Flow), delivered with no flags.
  ["review-removal sender shapon (Indiana Flow, 2026-11-27)", goodLead({ name: "shapon", email: "shaponhossen98@gmail.com" }), {}, "email-address"],
  ["review-removal phone on another gmail", goodLead({ phone: "(917) 926-1831", email: "s@gmail.com" }), {}, "phone"],
  ["negative review removal, from gmail", goodLead({ email: "s@gmail.com", message: "I am a Google negative review removal expert and positive review provider." }), {}, "blocked-keyword"],
  ["negative reviews delete, emoji list", goodLead({ email: "s@gmail.com", message: "My service \u2705 Google Negative Reviews Delete \u2705 Google maps Positive Reviews" }), {}, "blocked-keyword"],
  ["homeandbuildingbiz.com sender (CM&M)", goodLead({ email: "bakleysmith@homeandbuildingbiz.com" }), {}, "email-domain"],
  ["robotics companies pay (Newman's, 2026-11-18)", goodLead({ message: "Robotics companies pay businesses like yours to record everyday hands-on work." }), {}, "blocked-keyword"],
  ["blocklisted name: HAME WALLS. with a company after it", goodLead({ name: "HAME WALLS. - Growth Team" }), {}, "blocked-name"],
  ["blocklisted site mentioned in message", goodLead({ message: "See www.AdsMogul.com for details" }), {}, "mention"],
  ["bot template message (Indiana Flow, 2026-09)", goodLead({ message: "I would like more information.  Please contact me by email!" }), {}, "template"],
  ["VAs 4 Hire in the message (Philip, 2026-09-23)", goodLead({ message: "VAs 4 Hire — trained assistants from $6/hr." }), {}, "blocked-keyword"],
  ["VAs4Hire in the name field", goodLead({ name: "VAs4Hire Team" }), {}, "blocked-keyword"],
  ["virtual assistant in the message", goodLead({ message: "A virtual assistant can answer your phones." }), {}, "blocked-keyword"],
  ["Wikipedia in the message (Philip, 2026-09-25)", goodLead({ message: "We can create a Wikipedia page for your business." }), {}, "blocked-keyword"],
  ["FreeB2BData in the message (Philip, 2026-09-25)", goodLead({ message: "Download contractor lists free at FreeB2BData." }), {}, "blocked-keyword"],
  ["FreeB2BData in the name field", goodLead({ name: "FreeB2BData" }), {}, "blocked-keyword"],
  ["freelance writer in the message (Philip, 2026-10-20)", goodLead({ message: "I am a freelance writer offering guest posts for your blog." }), {}, "blocked-keyword"],
  ["TrueReview in the message (Philip, 2026-10-21)", goodLead({ message: "TrueReview can get your business more 5-star Google reviews." }), {}, "blocked-keyword"],
  ["TrueReview in the name field", goodLead({ name: "TrueReview" }), {}, "blocked-keyword"],
  ["Fine Touch Marketing in the message (Philip, 2026-10-26)", goodLead({ message: "Fine Touch Marketing can get your phone ringing." }), {}, "blocked-keyword"],
  ["Fine Touch Marketing in the name field", goodLead({ name: "Fine Touch Marketing" }), {}, "blocked-keyword"],
  ["United Marketing LLC in the message (Philip, 2026-11-05)", goodLead({ message: "This is United Marketing LLC with an offer for you." }), {}, "blocked-keyword"],
  ["United Marketing LLC in the name field", goodLead({ name: "United Marketing LLC" }), {}, "blocked-keyword"],
  ["melottogroup.com sender address (Philip, 2026-10-20)", goodLead({ email: "info@melottogroup.com" }), {}, "email-domain"],
  ["spiritaerospace.com sender address (Philip, 2026-10-22)", goodLead({ email: "info@spiritaerospace.com" }), {}, "email-domain"],
  ["copyspire.com sender address (Philip, 2026-10-22)", goodLead({ email: "info@copyspire.com" }), {}, "email-domain"],
  ["onehello.site sender address (Philip, 2026-10-22)", goodLead({ email: "info@onehello.site" }), {}, "email-domain"],
  ["mariasites.com sender address (Philip, 2026-10-22)", goodLead({ email: "info@mariasites.com" }), {}, "email-domain"],
  ["SEO in the message (Philip, 2026-09-22)", goodLead({ message: "Your SEO needs work, I can fix it." }), {}, "blocked-keyword"],
  ["digital marketing in an extra field", goodLead({ address: "Digital marketing for your company" }), {}, "blocked-keyword"],
  ["bot template in an extra field (address)", goodLead({ address: "12 Main St. I would like more information. Please contact me by email" }), {}, "template"],
  ["bot template with a long job description around it", goodLead({ message: "Hi there. I would like more information. Please contact me by email. Our kitchen sink drains slowly and the garbage disposal hums but won't turn." }), {}, "template"],
  ["bot template + business name (Alpha Omega, 2026-09-21)", goodLead({ message: "I would like more information. Please contact me by email — contact alpha omega plumbing." }), {}, "template"],
  ["link markup: <a href> in the message (Power Construction, 2026-09-18)", goodLead({ message: "<a href=https://dog-house.sbs/>dog house casino</a>" }), {}, "link-markup"],
  ["link markup: BBCode [url=] in the message", goodLead({ message: "[url=https://spam.example]cheap[/url]" }), {}, "link-markup"],
  ["sqlmap: referer is the API path, no JavaScript", goodLead({ _elapsed: undefined }), { origin: "", referer: "https://www.testplumbing.com/api/contact" }, "automation"],
  ["script: no origin/referer headers, no JavaScript", goodLead({ _elapsed: undefined }), { origin: "" }, "automation"],
  ["form bot: honeypot filled, no JavaScript", goodLead({ _elapsed: undefined, referral_code: "http://spam" }), {}, "automation"],
  ["bot: honeypot filled AND submitted instantly", goodLead({ _elapsed: 200, referral_code: "x" }), {}, "automation"],
  ["bot user agent + no JavaScript (VeraFormaBot, Andrews 2026-11-18)", goodLead({ _elapsed: undefined }), { "user-agent": "VeraFormaBot/1.0 (+https://example.com/bot)" }, "automation"],
  ["python-requests + no JavaScript", goodLead({ _elapsed: undefined }), { "user-agent": "python-requests/2.32.3" }, "automation"],
  // Newman's, 2026-11-20 — as logged: keyboard-mash gmail + no JavaScript.
  ["keyboard-mash email + no JavaScript (Jimmy, Newman's 2026-11-20)",
    goodLead({ _elapsed: undefined, name: "Jimmy", phone: "+16285024639", email: "hdfjjvg@gmail.com", message: "I would like to schedule a consultation. Please call me at +16285024639." }),
    { origin: "https://www.testplumbing.com", referer: "https://www.testplumbing.com/contact-us" }, "automation"],
  ["keyboard-mash email + no JavaScript (Tom, Newman's 2026-11-20)",
    goodLead({ _elapsed: undefined, name: "Tom", phone: "+12142231973", email: "jdfjjvff@gmail.com", message: "I would like to schedule a consultation. Please call me at +12142231973." }),
    { origin: "https://www.testplumbing.com", referer: "https://www.testplumbing.com/contact-us" }, "automation"],
  // Newman's, 2026-11-23 — as logged: same template, addresses the keyboard-mash rule misses.
  ["no-JS template (Tom, Newman's 2026-11-23 00:11)",
    goodLead({ _elapsed: undefined, name: "Tom", phone: "+19056307639", email: "jvgjc@gmail.com", message: "I would like to schedule a consultation. Please call me at +19056307639." }),
    { origin: "https://www.testplumbing.com", referer: "https://www.testplumbing.com/contact-us" }, "template"],
  ["no-JS template (skjs, Newman's 2026-11-23 01:42)",
    goodLead({ _elapsed: undefined, name: "skjs", phone: "+12136923167", email: "msjsj99@gmail.com", message: "I would like to schedule a consultation. Please call me at +12136923167." }),
    { origin: "https://www.testplumbing.com", referer: "https://www.testplumbing.com/contact-us" }, "template"],
  ["honeypot copies the message's opening + no origin/referer", goodLead({ referral_code: "Hi,", message: "Hi,\n\nRobots pay you to film your crew." }), { origin: "" }, "automation"],
  ["bot: instant submit from a foreign origin", goodLead({ _elapsed: 100 }), { origin: "https://evil.example" }, "automation"],
  // Power Construction, 2026-11-08 — the "product review" bot, as the Vercel logs recorded it.
  ["product-review bot: unassigned area code 783 + origin/referer disagree + no JavaScript",
    goodLead({ _elapsed: undefined, name: "Jan Stoltenberg", phone: "+1 (783) 632-9565", email: "apriledwardslwybc@colmbus.us", message: "My locust loves to play with it.", address: "New York" }),
    { origin: "https://testplumbing.com", referer: "https://www.testplumbing.com/" }, "automation"],
  ["product-review bot: unassigned area code 788 + no JavaScript (origin matched)",
    goodLead({ _elapsed: undefined, name: "Frank Kohler", phone: "+1 (788) 850-8997", email: "dublintakyah15011998@outlook.com", message: "this product is ghetto.", address: "New York" }),
    { origin: "https://www.testplumbing.com", referer: "https://www.testplumbing.com/" }, "automation"],
  ["product-review bot: origin/referer disagree + no JavaScript, even with a real area code",
    goodLead({ _elapsed: undefined }),
    { origin: "https://testplumbing.com", referer: "https://www.testplumbing.com/" }, "automation"],
  // 2.82.0 (Philip, 2026-12-18): a bot or non-browser User-Agent alone is withheld.
  ["bot user agent alone (JS ran)", goodLead(), { "user-agent": "SomeCrawler/2.0" }, "bot-user-agent"],
  ["HeadlessChrome alone (Matthew Latman auto-dialer pitch, 2026-12-12)", goodLead(),
    { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/136.0.7103.25 Safari/537.36" }, "bot-user-agent"],
  ["bare Mozilla/5.0 (Neil Fox, 2026-12-14)", goodLead(), { "user-agent": "Mozilla/5.0" }, "bot-user-agent"],
  ["non-browser agent (HiberChat via SunriseTranscriptionReach, 2026-11-09)", goodLead(),
    { "user-agent": "SunriseTranscriptionReach/1.0 (+https://sunrisetranscription.com)" }, "bot-user-agent"],
]) {
  await test(`withheld: ${label}`, async () => {
    const res = await handleLead(jsonReq(body, headers), CONFIG);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(data, { ok: true }, "same success shape, but no delivered flag");
    assert.equal(calls.sheet.length, 0);
    assert.equal(calls.email.length, 0);
    assert.equal(calls.blocked.length, 1);
    assert.equal(calls.blocked[0].layer, layer);
    assert.equal(calls.blocked[0].delivered, "");
  });
}

// ── Delivered and flagged (used to be silent blocks) ────────────
for (const [label, body, headers, flag] of [
  ["wrong origin alone (domain missing from allowedOrigins)", goodLead(), { origin: "https://www.newdomain.com", referer: "https://www.newdomain.com/contact" }, /origin not in allowedOrigins/],
  ["too fast alone", goodLead({ _elapsed: 200 }), {}, /submitted 200ms/],
  ["Cyrillic name", goodLead({ name: "Олена Коваль" }), {}, /non-latin/],
  ["keyword phrase", goodLead({ message: "Our outsourcing team needs a plumber at the office" }), {}, /keyword:virtualAssistant/],
  ["unusual TLD", goodLead({ email: "owner@smith.top" }), {}, /email-tld/],
  ["gibberish", goodLead({ message: "NAEWTRER365118NEYHRTGE" }), {}, /gibberish/],
  // A person on a brand-new overlay our copy of the NANPA list doesn't know yet: their
  // browser ran the form's JavaScript, so it is the only signal → delivered.
  ["unassigned area code alone (JS ran)", goodLead({ phone: "(783) 632-9565" }), {}, /phone area code 783 is not assigned/],
  ["origin/referer disagree alone (JS ran)", goodLead(), { origin: "https://testplumbing.com", referer: "https://www.testplumbing.com/contact" }, /origin and referer disagree/],
  ["keyboard-mash email alone (JS ran, 2.56.0)", goodLead({ email: "hdfjjvg@gmail.com" }), {}, /keyboard-mash email/],
  ["honeypot copied from the message alone (JS ran, 2.55.0)", goodLead({ referral_code: "Hi,", message: "Hi, my water heater is leaking" }), {}, /copied from the message/],
  // Alpha Omega, 2026-11-16 — a real hospital buyer whose browser put its company name in
  // the honeypot. Delivered; the company also appears later in the message, which must
  // NOT count as "copied from the message".
  ["real lead: autofilled company name in the honeypot (Maluhia, 2026-11-16)",
    goodLead({ name: "DELILAH VILLA", phone: "8088323008", email: "devilla@hhsc.org", referral_code: "MALUHIA", message: "Hello,\nI am reaching out from Maluhia Hospital. I want to know if you offer water treatment services for cooling tower water systems and legionella testing.\nThank you!" }),
    {}, /honeypot filled \(MALUHIA\) — browser autofill/],
]) {
  await test(`delivered + flagged: ${label}`, async () => {
    const res = await handleLead(jsonReq(body, headers), CONFIG);
    const data = await res.json();
    assert.equal(data.delivered, true);
    assert.equal(calls.sheet.length, 1);
    assert.equal(calls.email.length, 1);
    assert.ok(!calls.email[0].html.toLowerCase().includes("flag"), "the client never sees a spam label");
    const automation = /origin|submitted|area code|honeypot|copied|JavaScript|user agent|keyboard-mash/.test(String(flag));
    if (automation) {
      assert.equal(data.conversion, false, "a bot-signal lead fires no conversion (2.55.0)");
      assert.equal(data.leadId, undefined, "no lead id reaches the thank-you page");
    } else {
      assert.ok(data.leadId, "a content-only flag still counts as a conversion");
    }
    const row = calls.blocked.find((b) => b.layer === "delivered-flagged");
    assert.ok(row, "flagged row logged");
    assert.match(row.matched, flag);
    assert.equal(row.delivered, "Yes");
    assert.equal(row.urgent, "", "a delivered lead never raises an urgent alert");
  });
}

// ── Same sender at a different client (2.82.0) ─────────────────────────────
/** Forget what was sent, but keep what the store remembers. */
function clearCalls() {
  calls.sheet.length = 0;
  calls.email.length = 0;
  calls.blocked.length = 0;
}
const OTHER_CLIENT = { ...CONFIG, site: "other-plumbing-website", phone: "(808) 555-0123" };
const SAME_CLIENT_SECOND_SITE = { ...CONFIG, site: "testplumbing-second-site" };

await test("repeat sender: the same email delivered to another client this week → withheld", async () => {
  const first = await handleLead(jsonReq(goodLead({ email: "matt.l@gmail.com", phone: "(949) 555-3131" })), CONFIG);
  assert.equal((await first.json()).delivered, true);
  clearCalls();
  const second = await handleLead(
    jsonReq(goodLead({ email: "matt.l@gmail.com", phone: "(312) 555-7788", message: "A different pitch, reworded" })),
    OTHER_CLIENT
  );
  assert.deepEqual(await second.json(), { ok: true });
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "repeat-sender");
  assert.match(calls.blocked[0].matched, /same email already delivered to test-site within 7 days/);
  assert.equal(calls.blocked[0].urgent, "", "a cross-client repeat never raises an urgent alert");
});

await test("repeat sender: the same phone on a new address at another client → withheld", async () => {
  await handleLead(jsonReq(goodLead({ email: "a1@example.com", phone: "(415) 555-3434" })), CONFIG);
  clearCalls();
  await handleLead(jsonReq(goodLead({ email: "b2@example.com", phone: "415-555-3434" })), OTHER_CLIENT);
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "repeat-sender");
});

await test("repeat sender over Redis: seen across sites even though each site's memory is separate", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  await handleLead(jsonReq(goodLead({ email: "anwar@example.com", phone: "(949) 555-6656" })), CONFIG);
  _resetRepeatMemory(); // another site = another Vercel project = empty memory
  clearCalls();
  await handleLead(jsonReq(goodLead({ email: "anwar@example.com", phone: "(949) 555-6656", message: "Plumbing leads, pay per lead" })), OTHER_CLIENT);
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "repeat-sender");
  assert.match(calls.blocked[0].matched, /same email and phone already delivered to test-site within 7 days \(redis\)/);
  redisBehaviour = "down";
  _resetRepeatMemory();
  clearCalls();
  const res = await handleLead(jsonReq(goodLead({ email: "anwar@example.com", phone: "(949) 555-6656", message: "Third try" })), { ...OTHER_CLIENT, site: "third", phone: "(305) 555-0144" });
  assert.equal((await res.json()).delivered, true, "a Redis outage never blocks a lead");
});

await test("repeat sender: the same client's second site (same business phone) is not another client", async () => {
  await handleLead(jsonReq(goodLead({ email: "homeowner@example.com", phone: "(808) 555-4545" })), CONFIG);
  clearCalls();
  const res = await handleLead(
    jsonReq(goodLead({ email: "homeowner@example.com", phone: "(808) 555-4545", message: "Following up on my water heater" })),
    SAME_CLIENT_SECOND_SITE
  );
  assert.equal((await res.json()).delivered, true);
});

await test("repeat sender: the same customer writing to the same client again is still delivered", async () => {
  await handleLead(jsonReq(goodLead({ email: "again@example.com", phone: "(512) 555-6767" })), CONFIG);
  clearCalls();
  const res = await handleLead(jsonReq(goodLead({ email: "again@example.com", phone: "(512) 555-6767", message: "Also my sink" })), CONFIG);
  assert.equal((await res.json()).delivered, true);
});

await test("repeat sender: Roundhouse's own test address reaches every client", async () => {
  await handleLead(jsonReq(goodLead({ email: "qa-test@getroundhouse.com", phone: "(512) 555-1212" })), CONFIG);
  clearCalls();
  const res = await handleLead(jsonReq(goodLead({ email: "qa-test@getroundhouse.com", phone: "(512) 555-1212" })), OTHER_CLIENT);
  assert.equal((await res.json()).delivered, true);
});

await test("repeat sender: a withheld lead doesn't count as delivered to the first client", async () => {
  // Withheld at client A (blocklisted domain) → never recorded → client B still gets it.
  await handleLead(jsonReq(goodLead({ email: "x@vettedvas.com" })), CONFIG);
  clearCalls();
  const res = await handleLead(jsonReq(goodLead({ email: "fresh@example.com", phone: "(512) 555-9090" })), OTHER_CLIENT);
  assert.equal((await res.json()).delivered, true);
});

// ── Honeypot the browser itself autofilled (2.82.0) ─────────────────────────
await test("honeypot marked :autofill by the form → delivered, no flag, conversion counts (Phyllis Pedrick, 2026-12-10)", async () => {
  const res = await handleLead(
    jsonReq(goodLead({ name: "phyllis h Pedrick", referral_code: "phpedrick@gmail.com", _hp_autofill: 1, message: "Repair cracks in ceramic tile in kitchen." })),
    CONFIG
  );
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.ok(data.leadId, "a person's autofill is not a bot signal");
  assert.equal(calls.sheet.length, 1);
  assert.equal(calls.blocked.length, 0, "nothing to flag");
});

await test("honeypot marked :autofill but no JavaScript → still treated as a bot signal", async () => {
  const res = await handleLead(jsonReq(goodLead({ referral_code: "x", _hp_autofill: 1, _elapsed: undefined })), CONFIG);
  await res.json();
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "automation");
});

await test("honeypot marked :autofill but copied from the message → still a bot", async () => {
  const res = await handleLead(
    jsonReq(goodLead({ referral_code: "Hi,", _hp_autofill: 1, message: "Hi, my sink is clogged again" })),
    CONFIG
  );
  const data = await res.json();
  assert.equal(data.conversion, false);
  assert.match(calls.blocked.find((b) => b.layer === "delivered-flagged").matched, /copied from the message/);
});

await test("honeypot filled without the :autofill mark → unchanged: delivered, flagged, no conversion", async () => {
  const res = await handleLead(jsonReq(goodLead({ referral_code: "Anderson" })), CONFIG);
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.equal(data.conversion, false);
});

// ── Real browsers' User-Agents are never treated as bots (2.82.0) ──────────
for (const [label, ua] of [
  ["Chrome on Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"],
  ["Safari on iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"],
  ["Chrome on iPad (CriOS)", "Mozilla/5.0 (iPad; CPU OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.86 Mobile/15E148 Safari/604.1"],
  ["Firefox on Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:131.0) Gecko/20100101 Firefox/131.0"],
  ["Facebook in-app browser", "Mozilla/5.0 (Linux; Android 14; SM-S918U Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/492.0.0.62.109;]"],
  ["Samsung Internet", "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A546U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36"],
  ["CUBOT phone", "Mozilla/5.0 (Linux; Android 12; CUBOT KINGKONG 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"],
  ["no User-Agent at all (privacy tool)", ""],
]) {
  await test(`delivered, counted: ${label}`, async () => {
    const res = await handleLead(jsonReq(goodLead(), ua ? { "user-agent": ua } : {}), CONFIG);
    const data = await res.json();
    assert.equal(data.delivered, true);
    assert.ok(data.leadId, "no bot signal, so the conversion counts");
    assert.equal(calls.sheet.length, 1);
  });
}

// ── The audit's false positives (2026-09-16) — all must reach the client ─────
for (const message of [
  "Leaking water heater, can send a 30 second video of it",
  "Found you on the first page of google, need a quote for a new roof",
  "Commercial kitchen at the Hard Rock casino needs a grease trap pumped",
  "We are open to selling the house after the repair, need estimate",
  "Our sprinklers run on autopilot but zone 3 is broken",
  "Please reply yes and I will send pictures",
]) {
  await test(`real customer wording is delivered unflagged: "${message.slice(0, 40)}…"`, async () => {
    const res = await handleLead(jsonReq(goodLead({ message })), CONFIG);
    assert.equal((await res.json()).delivered, true);
    assert.equal(calls.blocked.length, 0);
  });
}

// 2.58.0 — the Newman's bot phrase, typed by a real visitor whose browser ran the form.
await test("real visitor typing the no-JS bot phrase is delivered unflagged", async () => {
  const res = await handleLead(jsonReq(goodLead({ message: "I would like to schedule a consultation. Please call me at 801-555-0142 after 5." })), CONFIG);
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.ok(data.leadId, "counts as a conversion");
  assert.equal(calls.email.length, 1);
  assert.equal(calls.blocked.length, 0);
});

// ── Device clocks ────────────────────────────────────────────────
await test("clock: form open 3 minutes on a device 5 minutes FAST → delivered (old _ts page)", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: undefined, _ts: Date.now() - 180_000 + 300_000 })), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked.length, 0, "an implausible clock is unknown time, not a signal");
});

await test("clock: _elapsed is used even when _ts disagrees wildly", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: 45_000, _ts: Date.now() + 3_600_000 })), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked.length, 0);
});

await test("clock: autofilled honeypot on a fast-clock device (old _ts page) → delivered", async () => {
  const res = await handleLead(
    jsonReq(goodLead({ _elapsed: undefined, _ts: Date.now() + 120_000, referral_code: "Jane" })),
    CONFIG
  );
  assert.equal((await res.json()).delivered, true);
});

await test("a page open for 6 hours → delivered, unflagged", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: 6 * 3600_000 })), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked.length, 0);
});

// ── Visible validation ───────────────────────────────────────────
await test("validation: short phone gets a visible message, not a silent block", async () => {
  const res = await handleLead(jsonReq(goodLead({ phone: "5551" })), CONFIG);
  const data = await res.json();
  assert.equal(res.status, 400);
  assert.deepEqual(data.errors, { phone: MESSAGES.phoneLength });
  assert.equal(calls.email.length, 0);
});

await test("validation: every missing field reported at once", async () => {
  const res = await handleLead(jsonReq({ _ts: Date.now() - 10_000 }), CONFIG);
  const data = await res.json();
  assert.equal(res.status, 400);
  assert.deepEqual(Object.keys(data.errors).sort(), ["address", "email", "message", "name", "phone"], "visible extra fields are required too");
});

await test("validation: a link in the name is visible; a link in the message is allowed", async () => {
  const bad = await handleLead(jsonReq(goodLead({ name: "www.seo.com" })), CONFIG);
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).errors.name, MESSAGES.nameHasLink);

  reset();
  const ok = await handleLead(
    jsonReq(goodLead({ message: "The house is here https://maps.google.com/?q=12+Main" })),
    CONFIG
  );
  assert.equal((await ok.json()).delivered, true);
});

await test("validation: message over 600 characters", async () => {
  const res = await handleLead(jsonReq(goodLead({ message: "x".repeat(601) })), CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.message, MESSAGES.messageTooLong);
});

// ── Delivered but recorded ───────────────────────────────────────
await test("autofill: honeypot filled, JS ran, open 3s+ → delivered, flagged Delivered=Yes", async () => {
  const res = await handleLead(jsonReq(goodLead({ referral_code: "DLNR DOBOR" })), CONFIG);
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.equal(calls.email.length, 1);
  assert.equal(calls.blocked.length, 1);
  assert.equal(calls.blocked[0].layer, "delivered-flagged");
  assert.match(calls.blocked[0].matched, /browser autofill/);
  assert.equal(calls.blocked[0].delivered, "Yes");
  assert.equal(calls.blocked[0].urgent, "", "a delivered lead never raises an urgent alert");
});

await test("a real no-JavaScript customer (CM&M, 2026-10-03) is withheld WITH an urgent alert (2.59.0)", async () => {
  const res = await handleLead(
    jsonReq(goodLead({ _elapsed: undefined, phone: "951-454-0991", message: "state water heater no hot water is under warranty" }), {
      origin: "https://www.testplumbing.com",
      referer: "https://www.testplumbing.com/lp/water-heater?gad_source=1",
    }),
    CONFIG
  );
  const data = await res.json();
  assert.equal(data.ok, true, "same thanks as any withheld lead");
  assert.equal(data.delivered, undefined);
  assert.equal(calls.email.length, 0);
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "no-javascript");
  assert.match(calls.blocked[0].matched, /^no JavaScript/);
  assert.equal(calls.blocked[0].urgent, "yes", "a real-looking no-JS lead must alert so it can be rescued");
});

await test("Origin 'null' (privacy setting, redirect) is not read as a mismatch", async () => {
  const res = await handleLead(jsonReq(goodLead(), { origin: "null", referer: "https://www.testplumbing.com/contact" }), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.ok(!(calls.blocked[0]?.matched ?? "").includes("disagree"));
});

await test("a fake 555-01xx phone gets a visible message, not a silent block", async () => {
  const res = await handleLead(jsonReq(goodLead({ phone: "(202) 555-0154" })), CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.phone, MESSAGES.phoneNotReal);
  assert.equal(calls.email.length, 0);
});

await test("central log: a +1 phone is sent as text, not a formula (was #ERROR!)", async () => {
  await handleLead(jsonReq(goodLead({ referral_code: "Jane", phone: "+1 (512) 555-2100", message: "=HYPERLINK(1) leak" })), CONFIG);
  assert.equal(calls.blocked[0].phone, "'+1 (512) 555-2100");
  assert.equal(calls.blocked[0].message, "'=HYPERLINK(1) leak");
  assert.equal(calls.sheet[0].phone, "+1 (512) 555-2100", "the client's own sheet row is unchanged");
});

await test("no timing token (JS never ran) → withheld as no-javascript, not delivered (2.59.0)", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: undefined })), CONFIG);
  assert.equal((await res.json()).delivered, undefined);
  assert.equal(calls.email.length, 0);
  assert.equal(calls.blocked[0].layer, "no-javascript");
  assert.match(calls.blocked[0].matched, /no JavaScript/);
  assert.notEqual(calls.blocked[0].delivered, "Yes");
});

await test("no JavaScript + a known pitch template → logged as template (quiet), not no-javascript", async () => {
  await handleLead(jsonReq(goodLead({ _elapsed: undefined, message: "Hey, do you guys still do drain cleaning? There is a private group that is opening up some of their regulations to help with some backing of plumbers. Ryan — New York Savings, NYC" })), CONFIG);
  assert.equal(calls.blocked[0].layer, "template");
  assert.equal(calls.blocked[0].urgent, "");
});

await test("2026-11-24 pitches are withheld even when JavaScript ran", async () => {
  const cases = [
    [{ message: "Hi, I just visited your site and wondered if you'd ever thought about having an engaging video to explain or promote what you do?" }, "template"],
    [{ message: "Hey, do you guys still do pipe repair? A private group is opening up some of their regulations to help with some backing of plumbers." }, "template"],
    [{ message: "Hi, you guys do drain cleaning right? Could I give you a call today? Eric — New York Savings, NYC" }, "template"],
    [{ message: "List yoursite.com in Google's Search Index so it can be visible in web search results! Add it today: siteindex.live" }, "template"],
    [{ name: "Joanna Riggs" }, "blocked-name"],
  ];
  for (const [over, layer] of cases) {
    calls.email.length = 0; calls.blocked.length = 0;
    await handleLead(jsonReq(goodLead(over)), CONFIG);
    assert.equal(calls.email.length, 0, JSON.stringify(over));
    assert.equal(calls.blocked[0].layer, layer, JSON.stringify(over));
  }
});

await test("no JavaScript but a validation error → the visible message still shows", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: undefined, phone: "555" })), CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.phone, MESSAGES.phoneLength);
});

// ── Failure handling ─────────────────────────────────────────────
await test("email rejected (quota) but sheet ok → still delivered, logged urgent", async () => {
  emailBehaviour = "reject";
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked[0].layer, "delivered-email-failed");
  assert.match(calls.blocked[0].matched, /sheet confirmed the row/);
  assert.equal(calls.blocked[0].urgent, "yes", "the client may never look at the sheet");
});

await test("sheet down but email ok → delivered, sheet failure logged (not urgent)", async () => {
  sheetStatus = 500;
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked.length, 1);
  assert.equal(calls.blocked[0].layer, "delivered-sheet-failed");
  assert.equal(calls.blocked[0].urgent, "");
});

for (const [label, status, bodyText] of [
  ["Apps Script threw ({ok:false} with 200)", 200, JSON.stringify({ ok: false, error: "TypeError: sheet is null" })],
  ["Google sign-in page with 200", 200, '<!DOCTYPE html><html><head><title>Sign in</title></head><body><a href="https://accounts.google.com/ServiceLogin">Sign in</a></body></html>'],
  ["Google script error page with 200", 200, "<!DOCTYPE html><html><head><title>Error</title></head><body>TypeError: Cannot read properties of null</body></html>"],
  ["health-check answer (no fields arrived)", 200, JSON.stringify({ ok: true, status: "listening" })],
]) {
  await test(`sheet: ${label} counts as NOT recorded`, async () => {
    sheetStatus = status;
    sheetBody = bodyText;
    emailBehaviour = "reject";
    const res = await handleLead(jsonReq(goodLead()), CONFIG);
    assert.equal(res.status, 500, "both failed → visitor told to call, never a fake thanks");
    assert.equal(calls.blocked[0].layer, "delivery-failed");
  });
}

await test("sheet: a plain-text success from an older client script is accepted", async () => {
  sheetBody = "Success";
  emailBehaviour = "reject";
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  assert.equal((await res.json()).delivered, true);
});

await test("total failure: UNDELIVERED lead reaches the Vercel logs even if the central log is broken", async () => {
  sheetStatus = 500;
  emailBehaviour = "throw";
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o) =>
    url === "https://blocked.test/exec" ? new Response(JSON.stringify({ ok: false, error: "boom" }), { status: 200 }) : real(url, o);
  const res = await handleLead(jsonReq(goodLead({ name: "Lost Lead Larry" })), CONFIG);
  globalThis.fetch = real;
  assert.equal(res.status, 500);
  assert.ok(consoleLines.some((l) => l.includes("UNDELIVERED LEAD") && l.includes("Lost Lead Larry")));
  assert.ok(consoleLines.some((l) => l.includes("ROW NOT RECORDED")), "a broken central log is called out");
});

await test("a withheld lead is recoverable from the Vercel logs when the central log is broken", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o) =>
    url === "https://blocked.test/exec" ? new Response("<html>Sign in</html>", { status: 200 }) : real(url, o);
  await handleLead(jsonReq(goodLead({ phone: "307-207-6448", name: "Withheld Wendy" })), CONFIG);
  globalThis.fetch = real;
  assert.ok(consoleLines.some((l) => l.includes("Withheld Wendy") && l.includes("307-207-6448")));
  assert.ok(consoleLines.some((l) => l.includes("ROW NOT RECORDED")));
});

await test("sheet AND email fail → visitor told to call, lead in the blocked log", async () => {
  sheetStatus = 500;
  emailBehaviour = "throw";
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  const data = await res.json();
  assert.equal(res.status, 500);
  assert.equal(data.ok, false);
  assert.match(data.error, /\(512\) 555-2199/);
  assert.equal(calls.blocked[0].layer, "delivery-failed");
});

await test("a retry after a total failure is delivered, not treated as a duplicate", async () => {
  const body = goodLead();
  sheetStatus = 500;
  emailBehaviour = "throw";
  await handleLead(jsonReq(body), CONFIG);
  reset();
  const res = await handleLead(jsonReq(body), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.email.length, 1);
});

await test("resubmitting with a corrected address is delivered, not swallowed as a duplicate", async () => {
  const body = goodLead();
  await handleLead(jsonReq(body), CONFIG);
  const fixed = await (await handleLead(jsonReq({ ...body, address: "14 Main St" }), CONFIG)).json();
  assert.equal(fixed.delivered, true);
  assert.equal(calls.email.length, 2);
});

await test("double-click: second identical submission is not delivered twice", async () => {
  const body = goodLead();
  const first = await (await handleLead(jsonReq(body), CONFIG)).json();
  const second = await (await handleLead(jsonReq(body), CONFIG)).json();
  assert.equal(second.delivered, true);
  assert.equal(second.leadId, first.leadId, "same leadId, so Ads dedupes too");
  assert.equal(calls.email.length, 1);
  assert.equal(calls.sheet.length, 1);
});


// ── Repeat leads (2.49.0 — hiberchat.com, ~16 identical pitches in an hour) ──
const HIBER = "We'd love to introduce our AI-powered customer support platform that helps businesses automate website conversations.";

await test("repeat: an identical lead after the double-click window is withheld and logged", async () => {
  const body = goodLead({ message: HIBER });
  await handleLead(jsonReq(body), CONFIG);
  _resetRateLimitMemory(); // a fresh request, past the double-click guard
  // Bypass the 2-minute guard: same fields, different case/spacing — same to a person.
  const again = await (await handleLead(jsonReq({ ...body, message: "  " + HIBER.toUpperCase() + "\n" }), CONFIG)).json();
  assert.equal(again.ok, true);
  assert.notEqual(again.delivered, true, "no conversion for a withheld copy");
  assert.equal(calls.email.length, 1);
  const row = calls.blocked.find((b) => b.layer === "repeat-lead");
  assert.ok(row, "logged centrally");
  assert.equal(row.urgent ?? "", "");
});

await test("repeat: same long message from rotating names — 2 delivered, 3rd on withheld", async () => {
  const names = ["Suraj Kumar", "Amit Shah", "Ravi Patel", "Neha Singh"];
  const results = [];
  for (const [i, name] of names.entries()) {
    const r = await (await handleLead(jsonReq(goodLead({ name, email: `x${i}@chatvendor.com`, message: HIBER })), CONFIG)).json();
    results.push(r.delivered === true);
  }
  assert.deepEqual(results, [true, true, false, false]);
  assert.equal(calls.email.length, 2);
  assert.equal(calls.blocked.filter((b) => b.layer === "repeat-message").length, 2);
});

await test("repeat: same message with only the phone in it changed — 3rd copy withheld (Newman's, 2026-11-20)", async () => {
  // As logged, with JS so only the repeat guard decides (no keyboard-mash addresses).
  const sends = [["Jimmy", "6285024639"], ["Tom", "2142231973"], ["Sam", "3105551299"]];
  const results = [];
  for (const [name, phone] of sends) {
    const r = await (await handleLead(jsonReq(goodLead({ name, phone, email: `${name.toLowerCase()}@example.com`, message: `I would like to schedule a consultation. Please call me at +1${phone}.` })), CONFIG)).json();
    results.push(r.delivered === true);
  }
  assert.deepEqual(results, [true, true, false]);
  assert.equal(calls.blocked.filter((b) => b.layer === "repeat-message").length, 1);
});

await test("repeat: a visitor resubmitting to correct their phone is delivered", async () => {
  const body = goodLead({ message: "Our kitchen sink has been backing up for three days and now the dishwasher drains into it too." });
  await handleLead(jsonReq(body), CONFIG);
  const fixed = await (await handleLead(jsonReq({ ...body, phone: "(512) 555-2101" }), CONFIG)).json();
  assert.equal(fixed.delivered, true);
  assert.equal(calls.email.length, 2);
});

await test("repeat: short identical messages from different people are all delivered", async () => {
  for (const [i, name] of ["Ann Lee", "Bob Day", "Cy Fox", "Di Ray"].entries()) {
    const r = await (await handleLead(jsonReq(goodLead({ name, email: `p${i}@example.com`, message: "Need a water heater quote" })), CONFIG)).json();
    assert.equal(r.delivered, true);
  }
});

await test("repeat: another site's identical lead is not a repeat", async () => {
  const body = goodLead({ message: HIBER });
  await handleLead(jsonReq(body), CONFIG);
  _resetRateLimitMemory();
  const other = await (await handleLead(jsonReq(body), { ...CONFIG, site: "other-site" })).json();
  assert.equal(other.delivered, true);
});

await test("repeat: a retry after a failed delivery is not a repeat", async () => {
  const body = goodLead({ message: HIBER });
  sheetStatus = 500;
  emailBehaviour = "throw";
  await handleLead(jsonReq(body), CONFIG);
  sheetStatus = 200;
  emailBehaviour = "ok";
  const retry = await (await handleLead(jsonReq(body), CONFIG)).json();
  assert.equal(retry.delivered, true);
});

await test("repeat: uses Upstash across instances; an outage never blocks a lead", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  const body = goodLead({ message: HIBER, name: "Upstash Tester" });
  await handleLead(jsonReq(body), CONFIG);
  _resetRepeatMemory(); // a different, cold instance
  _resetRateLimitMemory();
  const fromRedis = await (await handleLead(jsonReq({ ...body, message: HIBER.toLowerCase() }), CONFIG)).json();
  assert.notEqual(fromRedis.delivered, true, "Redis remembered it");
  assert.ok(calls.blocked.some((b) => b.layer === "repeat-lead" && /redis/.test(b.matched)));
  redisBehaviour = "down";
  _resetRepeatMemory();
  const fresh = await (await handleLead(jsonReq(goodLead()), CONFIG)).json();
  assert.equal(fresh.delivered, true);
});

// ── Adapting to each client's existing Apps Script ───────────────
await test("sheetMethod GET sends the row as query params", async () => {
  await handleLead(jsonReq(goodLead()), { ...CONFIG, sheetMethod: "GET" });
  assert.equal(calls.sheet.length, 1);
  assert.equal(calls.sheet[0].method, "GET");
  assert.equal(calls.sheet[0].query.name, "Jane Rivera");
  assert.equal(calls.sheet[0].query.address, "12 Main St");
});

await test("sheetPayload reshapes the row (rename keys, add a constant)", async () => {
  await handleLead(jsonReq(goodLead()), {
    ...CONFIG,
    sheetMethod: "GET",
    sheetPayload: (l) => ({ sheet: "Brandon Google Ads", name: l.name, phone: l.phone, pageUrl: l.source }),
  });
  assert.deepEqual(calls.sheet[0].query, {
    sheet: "Brandon Google Ads",
    name: "Jane Rivera",
    phone: "(512) 555-2100",
    pageUrl: "https://www.testplumbing.com/contact",
  });
});

await test("a visible extra field left blank is rejected with a visible message", async () => {
  const res = await handleLead(jsonReq(goodLead({ address: "" })), CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.address, "Please enter your address.");
  assert.equal(calls.email.length, 0);
});

await test("a hidden per-page value (declared as an extra field) reaches sheet and email", async () => {
  const cfg = { ...CONFIG, extraFields: [...CONFIG.extraFields, { name: "service", label: "Service", hidden: true }] };
  await handleLead(jsonReq(goodLead({ service: "Water heater replacement" })), cfg);
  assert.equal(calls.sheet[0].service, "Water heater replacement");
  assert.ok(calls.email[0].html.includes("Water heater replacement"));
});

await test("consent checkbox: unchecked → visible 400; checked → 'Yes' in sheet and email", async () => {
  const cfg = {
    ...CONFIG,
    extraFields: [...CONFIG.extraFields, { name: "consent", label: "Consent to contact", checkbox: true, required: true }],
  };
  const bad = await handleLead(jsonReq(goodLead()), cfg);
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).errors.consent);
  assert.equal(calls.email.length, 0);

  reset();
  const ok = await handleLead(jsonReq(goodLead({ consent: "yes" })), cfg);
  assert.equal((await ok.json()).delivered, true);
  assert.equal(calls.sheet[0].consent, "Yes");
  assert.ok(calls.email[0].html.includes("Consent to contact"));
});

await test("subjectPrefix is prepended to the email subject", async () => {
  await handleLead(jsonReq(goodLead()), { ...CONFIG, subjectPrefix: "[TEST] " });
  assert.ok(calls.email[0].subject.startsWith("[TEST] New Lead — "));
});

await test("a hidden extra field that is absent never blocks a lead", async () => {
  const cfg = { ...CONFIG, extraFields: [...CONFIG.extraFields, { name: "service", label: "Service", hidden: true }] };
  const res = await handleLead(jsonReq(goodLead()), cfg);
  assert.equal((await res.json()).delivered, true);
});

// ── Request size, Fetch Metadata, rate limiting ─────────────────
await test("oversized body (actual bytes) → silent, logged too-large, nothing delivered", async () => {
  const res = await handleLead(jsonReq(goodLead({ message: "x".repeat(MAX_BODY_BYTES) })), CONFIG);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.email.length, 0);
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.blocked[0].layer, "too-large");
});

await test("oversized declared Content-Length → rejected without reading the body", async () => {
  const req = new Request("https://www.testplumbing.com/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://www.testplumbing.com", "content-length": String(MAX_BODY_BYTES + 1) },
    body: JSON.stringify(goodLead()),
  });
  assert.deepEqual(await (await handleLead(req, CONFIG)).json(), { ok: true });
  assert.equal(calls.email.length, 0);
  assert.equal(calls.blocked[0].layer, "too-large");
});

await test("the largest possible real lead is far under the size cap and delivered", async () => {
  const big = goodLead({
    name: "N".repeat(100),
    email: `${"e".repeat(240)}@example.com`,
    message: "M".repeat(600),
    address: "A".repeat(200),
    source: `https://www.testplumbing.com/lp/water-heater?gclid=${"g".repeat(900)}&gbraid=${"b".repeat(300)}`,
  });
  assert.ok(JSON.stringify(big).length < 10_000);
  assert.equal((await (await handleLead(jsonReq(big), CONFIG)).json()).delivered, true);
});

await test("Sec-Fetch-Site: cross-site → silent, logged fetch-metadata", async () => {
  const res = await handleLead(jsonReq(goodLead(), { "sec-fetch-site": "cross-site" }), CONFIG);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(calls.email.length, 0);
  assert.equal(calls.blocked[0].layer, "fetch-metadata");
});

await test("Sec-Fetch-Site missing (older Safari), same-origin or same-site → delivered", async () => {
  for (const headers of [{}, { "sec-fetch-site": "same-origin" }, { "sec-fetch-site": "same-site" }]) {
    reset();
    const res = await handleLead(jsonReq(goodLead(), headers), CONFIG);
    assert.equal((await res.json()).delivered, true, JSON.stringify(headers));
  }
});

await test("rate limit: an office sending 6 real leads in 10 minutes → all delivered, the 6th flagged", async () => {
  const ipHeaders = { "x-forwarded-for": "203.0.113.7" };
  for (let i = 0; i < 5; i++) {
    const r = await handleLead(jsonReq(goodLead(), ipHeaders), CONFIG);
    assert.equal((await r.json()).delivered, true, `lead ${i + 1}`);
  }
  assert.equal(calls.blocked.length, 0);
  const sixth = await handleLead(jsonReq(goodLead({ name: "Sixth Person" }), ipHeaders), CONFIG);
  assert.equal((await sixth.json()).delivered, true);
  assert.equal(calls.email.length, 6);
  const row = calls.blocked.find((b) => b.layer === "delivered-flagged");
  assert.match(row.matched, /rate-limit/);
});

await test("rate limit: a flood (31st in 10 minutes) is withheld and logged with the full lead", async () => {
  const ipHeaders = { "x-forwarded-for": "203.0.113.70" };
  for (let i = 0; i < 30; i++) await handleLead(jsonReq(goodLead(), ipHeaders), CONFIG);
  assert.equal(calls.email.length, 30);
  const flood = await handleLead(jsonReq(goodLead({ name: "Flood Person" }), ipHeaders), CONFIG);
  assert.deepEqual(await flood.json(), { ok: true });
  assert.equal(calls.email.length, 30);
  const row = calls.blocked.find((b) => b.layer === "rate-limit-flood");
  assert.equal(row.name, "Flood Person");
  assert.equal(row.urgent, "", "a flood never spends the urgent-alert ration");
});

await test("rate limit: a different IP is unaffected; unknown IP is never limited", async () => {
  for (let i = 0; i < 6; i++) await handleLead(jsonReq(goodLead(), { "x-forwarded-for": "203.0.113.7" }), CONFIG);
  const other = await handleLead(jsonReq(goodLead(), { "x-forwarded-for": "198.51.100.9" }), CONFIG);
  assert.equal((await other.json()).delivered, true);
  reset();
  for (let i = 0; i < 8; i++) {
    const r = await handleLead(jsonReq(goodLead()), CONFIG);
    assert.equal((await r.json()).delivered, true, "no IP header → never limited");
  }
});

await test("rate limit: withheld spam and validation errors never count toward the limit", async () => {
  const ipHeaders = { "x-forwarded-for": "203.0.113.50" };
  for (let i = 0; i < 10; i++) await handleLead(jsonReq(goodLead({ email: "x@vettedvas.com" }), ipHeaders), CONFIG);
  for (let i = 0; i < 10; i++) await handleLead(jsonReq(goodLead({ phone: "555" }), ipHeaders), CONFIG);
  const real = await handleLead(jsonReq(goodLead(), ipHeaders), CONFIG);
  assert.equal((await real.json()).delivered, true);
  assert.equal(calls.blocked.filter((b) => b.layer === "delivered-flagged").length, 0);
});

await test("rate limit: uses Upstash when configured; falls back to memory when Upstash is down", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
  process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  const ipHeaders = { "x-forwarded-for": "203.0.113.99" };
  await handleLead(jsonReq(goodLead(), ipHeaders), CONFIG);
  assert.equal(calls.redis, 1);
  redisBehaviour = "down";
  const r = await handleLead(jsonReq(goodLead(), ipHeaders), CONFIG);
  assert.equal((await r.json()).delivered, true, "a store outage never blocks a lead");
  calls.redis = 0;
});

await test("rate limit can be disabled per site", async () => {
  for (let i = 0; i < 35; i++) {
    const r = await handleLead(jsonReq(goodLead(), { "x-forwarded-for": "203.0.113.8" }), { ...CONFIG, rateLimit: false });
    assert.equal((await r.json()).delivered, true);
  }
});

// ── Native (no-JavaScript) posts ─────────────────────────────────
await test("native post (no JavaScript) → withheld, same success page with NO leadId (2.59.0)", async () => {
  const { _elapsed, ...fields } = goodLead();
  const res = await handleLead(nativeReq(fields), CONFIG);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/thank-you");
  assert.equal(calls.email.length, 0);
  assert.equal(calls.blocked[0].layer, "no-javascript");
  assert.equal(calls.blocked[0].urgent, "yes");
});

await test("native post: validation errors render a plain page listing them", async () => {
  const res = await handleLead(nativeReq({ name: "Jane", phone: "555", email: "", message: "hi" }), CONFIG);
  assert.equal(res.status, 400);
  const html = await res.text();
  assert.ok(html.includes(MESSAGES.phoneLength));
  assert.ok(html.includes(MESSAGES.emailMissing));
});

await test("native post: a keyword match with no JavaScript is withheld, keyword kept in the log", async () => {
  const { _elapsed, ...fields } = goodLead({ message: "need backlinks help, and a leak fixed" });
  const res = await handleLead(nativeReq(fields), CONFIG);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/thank-you");
  assert.equal(calls.email.length, 0);
  assert.equal(calls.blocked[0].layer, "no-javascript");
});

await test("native post: no-referrer policy (Origin: null, no Referer) → withheld, same success page", async () => {
  const { _elapsed, ...fields } = goodLead();
  const res = await handleLead(nativeReq(fields, { referer: "", origin: "null" }), CONFIG);
  assert.equal(res.status, 303);
  assert.equal(calls.email.length, 0);
});

await test("native post: withheld submission redirects to the success page with no leadId", async () => {
  const { _elapsed, ...fields } = goodLead({ email: "sam@vettedvas.com" });
  const res = await handleLead(nativeReq(fields), CONFIG);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/thank-you");
});

// ── No conversion for bot-signal leads (2.55.0) ──────────────────
await test("a clean lead still gets a lead id for its conversion", async () => {
  const data = await (await handleLead(jsonReq(goodLead()), CONFIG)).json();
  assert.ok(data.leadId);
  assert.equal(data.conversion, undefined);
});

await test("bot-signal lead: delivered, no lead id, log row says no conversion fired", async () => {
  const data = await (await handleLead(jsonReq(goodLead({ referral_code: "ACME CO" })), CONFIG)).json();
  assert.deepEqual(data, { ok: true, delivered: true, conversion: false });
  assert.equal(calls.email.length, 1);
  assert.match(calls.blocked[0].matched, /no conversion fired/);
});

await test("bot-signal lead double-clicked: the repeat also carries no lead id", async () => {
  const body = goodLead({ referral_code: "ACME CO" });
  await handleLead(jsonReq(body), CONFIG);
  const again = await (await handleLead(jsonReq(body), CONFIG)).json();
  assert.deepEqual(again, { ok: true, delivered: true, conversion: false });
  assert.equal(calls.email.length, 1, "delivered once");
});

await test("a clean lead on a metaCapi site does send the CAPI event (control)", async () => {
  calls.meta = [];
  const data = await (await handleLead(jsonReq(goodLead()), { ...CONFIG, metaCapi: { pixelId: "1", accessToken: "t" } })).json();
  assert.ok(data.leadId);
  assert.equal(calls.meta.length, 1);
});

await test("bot-signal lead sends no Meta CAPI event", async () => {
  calls.meta = [];
  const data = await (await handleLead(jsonReq(goodLead({ referral_code: "ACME CO" })), { ...CONFIG, metaCapi: { pixelId: "1", accessToken: "t" } })).json();
  assert.equal(data.conversion, false);
  assert.equal(calls.meta?.length ?? 0, 0);
});

// ── Apps Script redirects (2.8.0) ────────────────────────────────
const SCRIPT_CONFIG = { ...CONFIG, sheetWebhook: "https://script.test/exec" };

await test("apps script: 302 then {ok:true} → the sheet counts as saved", async () => {
  const res = await handleLead(jsonReq(goodLead()), SCRIPT_CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.sheet.length, 1);
  assert.equal(calls.blocked.length, 0);
});

await test("apps script: 302 then {ok:false} → delivered-sheet-failed", async () => {
  outputBehaviour = "error";
  const res = await handleLead(jsonReq(goodLead()), SCRIPT_CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked[0].layer, "delivered-sheet-failed");
});

await test("apps script: ran but the answer can't be read → sheet UNCONFIRMED, not failed", async () => {
  outputBehaviour = "hang";
  const res = await handleLead(jsonReq(goodLead()), SCRIPT_CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.blocked[0].layer, "delivered-sheet-unconfirmed");
  assert.equal(calls.blocked[0].delivered, "Yes");
  assert.equal(calls.blocked[0].urgent, "", "the email reached the client");
});

await test("apps script: email failed + sheet unconfirmed → visitor thanked, urgent CHECK row", async () => {
  outputBehaviour = "hang";
  emailBehaviour = "reject";
  const res = await handleLead(jsonReq(goodLead()), SCRIPT_CONFIG);
  assert.equal(res.status, 200, "the script finished — telling them to call would be wrong");
  const row = calls.blocked[0];
  assert.equal(row.layer, "delivered-email-failed");
  assert.match(row.matched, /CHECK the client's sheet/);
  assert.equal(row.urgent, "yes");
});

await test("central log is written after the response when the platform supports it", async () => {
  const sym = Symbol.for("@vercel/request-context");
  const pending = [];
  globalThis[sym] = { get: () => ({ waitUntil: (p) => pending.push(p) }) };
  const real = globalThis.fetch;
  let releaseLog;
  globalThis.fetch = async (url, o) => {
    if (url === "https://blocked.test/exec") await new Promise((r) => (releaseLog = r));
    return real(url, o);
  };
  try {
    const res = await handleLead(jsonReq(goodLead({ name: "Олена Коваль" })), CONFIG);
    assert.equal((await res.json()).delivered, true, "answered while the log was still pending");
    assert.equal(pending.length, 1);
    releaseLog();
    await pending[0];
    assert.equal(calls.blocked[0].layer, "delivered-flagged");
  } finally {
    delete globalThis[sym];
    globalThis.fetch = real;
  }
});

// ── Monitor mode ─────────────────────────────────────────────────
const SECRET = "monitor-secret-0123456789";
async function withSecret(fn) {
  process.env.LEAD_MONITOR_SECRET = SECRET;
  try {
    await fn();
  } finally {
    delete process.env.LEAD_MONITOR_SECRET;
  }
}

await test("monitor: its headless Chromium is not withheld as a bot (2.82.0)", async () => {
  await withSecret(async () => {
    const res = await handleLead(
      jsonReq(goodLead(), {
        "x-roundhouse-monitor": SECRET,
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
      }),
      CONFIG
    );
    const data = await res.json();
    assert.equal(data.monitor.email, "sent", "the monitor still reaches delivery");
    assert.equal(data.monitor.withheld, undefined);
  });
});

await test("monitor: runs the real checks and email, never reaches the client", async () => {
  await withSecret(async () => {
    const res = await handleLead(jsonReq(goodLead(), { "x-roundhouse-monitor": SECRET }), CONFIG);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.delivered, false, "no conversion can fire");
    assert.equal(data.monitor.email, "sent");
    assert.equal(data.monitor.emailId, "email_123");
    assert.deepEqual(data.monitor.flags, []);
    assert.equal(data.monitor.sheetConfigured, true);
    assert.equal(calls.sheet.length, 0, "client sheet untouched");
    assert.deepEqual(calls.email[0].to, ["delivered@resend.dev"], "email goes to Resend's sink only");
    assert.ok(calls.email[0].subject.startsWith("[MONITOR] "));
    assert.equal(calls.blocked.length, 0, "nothing in the central log");
  });
});

await test("monitor: a misconfigured domain shows up as a flag", async () => {
  await withSecret(async () => {
    const res = await handleLead(
      jsonReq(goodLead(), { "x-roundhouse-monitor": SECRET, origin: "https://www.newdomain.com" }),
      CONFIG
    );
    assert.match((await res.json()).monitor.flags.join(" "), /origin not in allowedOrigins/);
  });
});

await test("monitor: a withheld submission and a Resend failure are reported, not hidden", async () => {
  await withSecret(async () => {
    const withheld = await handleLead(
      jsonReq(goodLead({ email: "x@vettedvas.com" }), { "x-roundhouse-monitor": SECRET }),
      CONFIG
    );
    assert.equal((await withheld.json()).monitor.withheld, "email-domain");
    reset();
    emailBehaviour = "reject";
    const failed = await handleLead(jsonReq(goodLead(), { "x-roundhouse-monitor": SECRET }), CONFIG);
    assert.match((await failed.json()).monitor.email, /Resend 429/);
    assert.equal(calls.blocked.length, 0);
  });
});

await test("monitor: a wrong or missing secret is treated as a normal lead", async () => {
  await withSecret(async () => {
    const res = await handleLead(jsonReq(goodLead(), { "x-roundhouse-monitor": "monitor-secret-WRONG56789" }), CONFIG);
    const data = await res.json();
    assert.equal(data.delivered, true);
    assert.equal(data.monitor, undefined);
    assert.deepEqual(calls.email[0].to, ["owner@testplumbing.com"]);
  });
  reset();
  const noSecretSet = await handleLead(jsonReq(goodLead(), { "x-roundhouse-monitor": "" }), CONFIG);
  assert.equal((await noSecretSet.json()).delivered, true, "no LEAD_MONITOR_SECRET → monitor mode can't be enabled");
});

// ── Roundhouse CRM webhook (2.73.0) ──────────────────────────────
const CRM_CONFIG = { ...CONFIG, ghlWebhook: "https://crm.test/hook" };

await test("CRM: unset → nothing is sent (every existing site unchanged)", async () => {
  const res = await handleLead(jsonReq(goodLead()), CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.crm.length, 0);
});

await test("CRM: a delivered lead is posted in the spec shape, E.164 phone, no flags", async () => {
  const res = await handleLead(
    jsonReq(goodLead({ name: "Jane  Mary Rivera", source: "https://www.testplumbing.com/lp/water-heater?utm_source=google&utm_campaign=wh&gclid=abc123" })),
    CRM_CONFIG
  );
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.equal(calls.crm.length, 1);
  const p = calls.crm[0];
  assert.equal(p.leadId, data.leadId);
  assert.equal(p.site, "test-site");
  assert.equal(p.firstName, "Jane");
  assert.equal(p.lastName, "Mary Rivera");
  assert.equal(p.phone, "+15125552100");
  assert.equal(p.email, "jane@example.com");
  assert.equal(p.address, "12 Main St");
  assert.equal(p.landingPage, "https://www.testplumbing.com/lp/water-heater");
  assert.equal(p.utmSource, "google");
  assert.equal(p.utmCampaign, "wh");
  assert.equal(p.gclid, "abc123");
  assert.equal(p.leadSource, "Google Ads");
  assert.equal(p.test, false);
  assert.ok(!("flags" in p) && !JSON.stringify(p).includes("flag"), "flags never reach the CRM");
  assert.ok(!("phoneDigits" in p));
});

await test("CRM: a flagged-but-delivered lead is sent without its flags", async () => {
  const res = await handleLead(jsonReq(goodLead({ _elapsed: 200 })), CRM_CONFIG);
  assert.equal((await res.json()).delivered, true);
  assert.equal(calls.crm.length, 1);
  assert.ok(calls.blocked.some((b) => b.layer === "delivered-flagged"), "flag is in the central log");
  assert.ok(!JSON.stringify(calls.crm[0]).match(/too-fast|timing|honeypot/i));
});

await test("CRM: a withheld lead never reaches the CRM", async () => {
  await handleLead(jsonReq(goodLead({ email: "x@vettedvas.com" })), CRM_CONFIG);
  assert.equal(calls.sheet.length, 0);
  assert.equal(calls.crm.length, 0);
});

await test("CRM: a plain website lead is Lead Source Website; subjectPrefix marks it test", async () => {
  await handleLead(jsonReq(goodLead()), { ...CRM_CONFIG, subjectPrefix: "[TEST] " });
  assert.equal(calls.crm[0].leadSource, "Website");
  assert.equal(calls.crm[0].test, true);
});

for (const behaviour of ["reject", "throw"]) {
  await test(`CRM: a ${behaviour} doesn't change the visitor's answer; logs delivered-ghl-failed`, async () => {
    crmBehaviour = behaviour;
    const res = await handleLead(jsonReq(goodLead()), CRM_CONFIG);
    const data = await res.json();
    assert.equal(data.delivered, true);
    assert.ok(data.leadId);
    assert.equal(calls.sheet.length, 1);
    assert.equal(calls.email.length, 1);
    const row = calls.blocked.find((b) => b.layer === "delivered-ghl-failed");
    assert.ok(row, "logged centrally");
    assert.notEqual(row.urgent, "yes", "not urgent: the lead is in the sheet and inbox");
  });
}

await test("CRM: sheet and email both failing is still delivery-failed even if the CRM took it", async () => {
  sheetStatus = 500;
  emailBehaviour = "reject";
  await handleLead(jsonReq(goodLead()), CRM_CONFIG);
  assert.equal(calls.crm.length, 1);
  assert.ok(calls.blocked.some((b) => b.layer === "delivery-failed"));
});


// ── File fields (2.84.0) ─────────────────────────────────────────
const FILE_CONFIG = { ...CONFIG, extraFields: [{ name: "resume", label: "Resume", file: "pdf" }] };
const PDF_BYTES = new TextEncoder().encode("%PDF-1.7\n%fake test pdf\n%%EOF\n");
function multipartReq(fields, file, headers = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
  if (file) fd.append("resume", file);
  return new Request("https://www.testplumbing.com/api/careers", {
    method: "POST",
    headers: { origin: "https://www.testplumbing.com", "x-lead-form": "fetch", ...headers },
    body: fd,
  });
}
const goodApplicant = () => { const l = goodLead(); delete l.address; return l; };

await test("file: a real PDF is delivered and attached; sheet/email get only a description", async () => {
  const res = await handleLead(multipartReq(goodApplicant(), new File([PDF_BYTES], "my cv <b>.pdf", { type: "application/pdf" })), FILE_CONFIG);
  const data = await res.json();
  assert.equal(data.delivered, true);
  assert.equal(calls.email.length, 1);
  const att = calls.email[0].attachments;
  assert.equal(att.length, 1);
  assert.equal(att[0].filename, "Resume - Jane Rivera.pdf", "named by us, never the visitor's filename");
  assert.deepEqual(Buffer.from(att[0].content, "base64"), Buffer.from(PDF_BYTES), "bytes arrive intact");
  assert.match(calls.email[0].html, /PDF attached \(1 KB\)/);
  assert.ok(!calls.email[0].html.includes("<b>"), "filename never reaches the email");
  assert.equal(calls.sheet[0].resume, "PDF attached (1 KB)");
});

await test("file: a .docx gets a visible message, nothing is sent", async () => {
  const res = await handleLead(multipartReq(goodApplicant(), new File(["PK\x03\x04 word"], "cv.docx")), FILE_CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.resume, "Please attach your resume as a PDF file.");
  assert.equal(calls.email.length, 0);
});

await test("file: an .exe renamed .pdf is caught by its bytes", async () => {
  const res = await handleLead(multipartReq(goodApplicant(), new File(["MZ\x90\x00 not a pdf"], "cv.pdf")), FILE_CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.resume, "Please attach your resume as a PDF file.");
  assert.equal(calls.email.length, 0);
});

await test("file: missing résumé gets a visible message", async () => {
  const res = await handleLead(multipartReq(goodApplicant(), null), FILE_CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.resume, "Please attach your resume as a PDF.");
});

await test("file: over the size limit gets a visible message, not a silent withhold", async () => {
  const big = new Uint8Array(4 * 1024 * 1024 + MAX_BODY_BYTES + 10);
  big.set(PDF_BYTES);
  const res = await handleLead(multipartReq(goodApplicant(), new File([big], "cv.pdf")), FILE_CONFIG);
  assert.equal(res.status, 400);
  assert.equal((await res.json()).errors.resume, "Please attach a PDF under 4 MB.");
  assert.equal(calls.email.length, 0);
});

await test("file: a site WITHOUT a file field still caps multipart at 64 KB", async () => {
  const big = new Uint8Array(MAX_BODY_BYTES + 10);
  const res = await handleLead(multipartReq(goodLead(), new File([big], "x.pdf")), CONFIG);
  assert.equal((await res.json()).ok, true);
  assert.equal(calls.email.length, 0, "withheld as too-large");
});

console.warn = quiet.warn;
console.error = quiet.error;
console.log = quiet.log;
console.log(`lead: ${passed} passed`);
