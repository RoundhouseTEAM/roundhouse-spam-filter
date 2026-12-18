/**
 * Repeat-lead guard for handleLead() — 2.49.0 (Philip, 2026-11-09).
 *
 * hiberchat.com sent the same pitch to the Alpha Omega form ~16 times in an hour. The
 * double-click guard only remembers a lead for 2 minutes, so every copy reached the
 * client. This remembers each DELIVERED lead for 30 days, per site:
 *
 *  - EXACT REPEAT — every field the same as a lead this site already delivered (name,
 *    phone, email, message, extra fields; case and spacing ignored) → withheld. The
 *    client already has that lead, word for word, so nothing is lost.
 *  - SAME MESSAGE, DIFFERENT DETAILS — a message of 60+ characters (numbers in it ignored,
 *    2.56.0) that this site has
 *    already delivered TWICE → the third copy onward is withheld. The second copy is
 *    still delivered, so a visitor who resubmits to correct their phone or email is
 *    never swallowed; only a bot rotating names behind one pitch is.
 *
 * Only delivered leads are recorded — a visitor retrying after a failed delivery is
 * delivered again — and the daily monitor is never recorded or checked.
 *
 * NEVER BLOCKS A LEAD BECAUSE OF ITS OWN FAILURE. A store that is down, slow or
 * unconfigured allows the lead. Store: Upstash Redis when its REST env vars are present
 * (exact across every Vercel instance, survives cold starts); otherwise in-memory per
 * instance, which still catches a burst that lands on one warm instance.
 */

import { createHash } from "node:crypto";

export const REPEAT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Messages shorter than this can be typed the same by two different people. */
export const REPEAT_MESSAGE_MIN_CHARS = 60;
/** This many delivered copies of one message are allowed; the next is withheld. */
export const REPEAT_MESSAGE_ALLOWED = 2;
const REDIS_TIMEOUT_MS = 1000;
const MEMORY_MAX_KEYS = 5000;

const memory = new Map(); // key -> { count, at }

/**
 * The message as the "same message" guard compares it: every run of digits becomes "#"
 * (2.56.0). A bot that writes its rotating phone number into the message ("Please call
 * me at +16285024639." — Newman's, 2026-11-20) otherwise makes every copy look new.
 */
export function messageShape(s) {
  return normalizeText(s).replace(/\d+/g, "#");
}

/** Lowercase, every run of whitespace one space, trimmed — "exactly the same" to a person. */
export function normalizeText(s) {
  return String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function hash(s) {
  return createHash("sha256").update(s).digest("hex").slice(0, 32);
}

/**
 * The two keys for a lead. `fields` is every field a visitor fills in, in a fixed order.
 * @returns {{ exact: string, message: string | null }}
 */
export function repeatKeys(site, fields, message) {
  const msg = messageShape(message);
  return {
    exact: `rh:lead-exact:${site}:${hash(fields.map(normalizeText).join("\u0000"))}`,
    message: msg.length >= REPEAT_MESSAGE_MIN_CHARS ? `rh:lead-msg:${site}:${hash(msg)}` : null,
  };
}

function redisEnv() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redisPipeline(commands) {
  const env = redisEnv();
  if (!env) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${env.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function memoryCount(key) {
  if (!key) return 0;
  const v = memory.get(key);
  if (!v) return 0;
  if (Date.now() - v.at > REPEAT_WINDOW_MS) {
    memory.delete(key);
    return 0;
  }
  return v.count;
}

/**
 * Whether this lead repeats one the site already delivered.
 * @returns {Promise<{ repeat: null | "repeat-lead" | "repeat-message", matched: string, store: string }>}
 */
export async function checkRepeat(keys) {
  try {
    let exact = 0;
    let message = 0;
    let store = "memory";
    const cmds = [["GET", keys.exact], ...(keys.message ? [["GET", keys.message]] : [])];
    const r = await redisPipeline(cmds);
    if (r && r.every((x) => x && !("error" in x))) {
      exact = Number(r[0]?.result) || 0;
      message = keys.message ? Number(r[1]?.result) || 0 : 0;
      store = "redis";
    } else {
      exact = memoryCount(keys.exact);
      message = memoryCount(keys.message);
    }
    if (exact >= 1) {
      return { repeat: "repeat-lead", matched: `identical to a lead this site already delivered (${store})`, store };
    }
    if (message >= REPEAT_MESSAGE_ALLOWED) {
      return {
        repeat: "repeat-message",
        matched: `same message already delivered ${message} times with other contact details (${store})`,
        store,
      };
    }
    return { repeat: null, matched: "", store };
  } catch {
    return { repeat: null, matched: "", store: "none" };
  }
}

/** Remember a delivered lead. Never throws. */
export async function recordDelivered(keys) {
  try {
    const ttl = String(Math.ceil(REPEAT_WINDOW_MS / 1000));
    const list = [keys.exact, keys.message].filter(Boolean);
    const cmds = list.flatMap((k) => [["INCR", k], ["EXPIRE", k, ttl]]);
    await redisPipeline(cmds);
    // Memory too, always: if Redis answers the check but fails here, or is down for the
    // next check, the warm instance still knows.
    const now = Date.now();
    if (memory.size > MEMORY_MAX_KEYS) {
      for (const [k, v] of memory) if (now - v.at > REPEAT_WINDOW_MS) memory.delete(k);
      while (memory.size > MEMORY_MAX_KEYS) memory.delete(memory.keys().next().value);
    }
    for (const k of list) memory.set(k, { count: memoryCount(k) + 1, at: now });
  } catch {
    /* never blocks */
  }
}

// ── Same sender, different client (2.82.0, Philip 2026-12-18) ───────────────
//
// A mass-outreach seller fills in every Roundhouse site with one email or phone: Matthew
// Latman hit Andrews, Make It Drain and CM&M in one night; Mike Anwar, Neil Fox and
// Johnny Bennet hit 3–4 sites each. A customer contacts the plumber near them, not two of
// our clients in different states in the same week. So once an email or phone has been
// DELIVERED to one business, the same email or phone at a DIFFERENT business within 7 days
// is withheld. The first business's client already has it; nothing is lost there.
//
// "Business" is the client's own phone number (config.phone), not the site name: Alpha
// Omega and IrriGators each run two sites, and a customer writing to both is one client.
// Accepted cost (Philip): a real person who contacts two of our clients in one week — a
// property manager in two cities, say — reaches only the first.
//
// Only meaningful with Upstash Redis connected to EVERY site (one shared database): the
// in-memory fallback lives inside one site's server, so it can never see another site.

export const SENDER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** Roundhouse's own test leads go to every site on purpose. */
const SENDER_EXEMPT_EMAIL = /@getroundhouse\.com$/;
const SENDER_EXEMPT_PHONES = new Set(["5125551212"]); // the daily monitor's number

const senderMemory = new Map(); // key -> Map(business -> { at, site })

/**
 * Keys for a sender: their email and their 10-digit phone, each hashed (no personal data
 * in the store).
 * @returns {string[]}
 */
export function senderKeys({ email, phoneDigits }) {
  const keys = [];
  const e = String(email ?? "").trim().toLowerCase();
  if (e.includes("@") && !SENDER_EXEMPT_EMAIL.test(e)) keys.push(`rh:sender:email:${hash(e)}`);
  const p = String(phoneDigits ?? "");
  if (p.length === 10 && !SENDER_EXEMPT_PHONES.has(p)) keys.push(`rh:sender:phone:${hash(p)}`);
  return keys;
}

/** The business id: the client's phone digits, else the site name. */
export function businessId(site, businessPhone) {
  const d = String(businessPhone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `tel:${d}` : `site:${site}`;
}

function senderMemoryOthers(key, business, now) {
  const m = senderMemory.get(key);
  if (!m) return [];
  const out = [];
  for (const [biz, v] of m) {
    if (now - v.at > SENDER_WINDOW_MS) m.delete(biz);
    else if (biz !== business) out.push(v.site);
  }
  return out;
}

/**
 * Whether this email or phone was already delivered to a different business this week.
 * Never blocks because of its own failure.
 * @returns {Promise<{ repeat: null | "repeat-sender", matched: string, store: string }>}
 */
export async function checkSender(keys, { business, site }) {
  try {
    if (!keys.length) return { repeat: null, matched: "", store: "none" };
    const now = Date.now();
    let others = [];
    const what = new Set();
    let store = "memory";
    const r = await redisPipeline(keys.map((k) => ["HGETALL", k]));
    if (r && r.every((x) => x && !("error" in x))) {
      store = "redis";
      for (const [k, { result }] of r.entries()) {
        // HGETALL answers a flat [field, value, field, value, …] list over REST.
        const flat = Array.isArray(result) ? result : [];
        for (let i = 0; i + 1 < flat.length; i += 2) {
          const biz = String(flat[i]);
          let v = {};
          try {
            v = JSON.parse(flat[i + 1]);
          } catch {
            /* unreadable entry */
          }
          if (biz !== business && now - Number(v.at || 0) <= SENDER_WINDOW_MS) {
            others.push(v.site || biz);
            what.add(keys[k].includes(":email:") ? "email" : "phone");
          }
        }
      }
    } else {
      for (const k of keys) {
        const o = senderMemoryOthers(k, business, now);
        if (o.length) what.add(k.includes(":email:") ? "email" : "phone");
        others.push(...o);
      }
    }
    others = [...new Set(others)];
    if (!others.length) return { repeat: null, matched: "", store };
    return {
      repeat: "repeat-sender",
      matched: `same ${[...what].join(" and ")} already delivered to ${others.join(", ")} within 7 days (${store})`,
      store,
    };
  } catch {
    return { repeat: null, matched: "", store: "none" };
  }
}

/** Remember that this sender was delivered to this business. Never throws. */
export async function recordSender(keys, { business, site }) {
  try {
    if (!keys.length) return;
    const now = Date.now();
    const value = JSON.stringify({ site, at: now });
    const ttl = String(Math.ceil(SENDER_WINDOW_MS / 1000));
    await redisPipeline(keys.flatMap((k) => [["HSET", k, business, value], ["EXPIRE", k, ttl]]));
    for (const k of keys) {
      if (!senderMemory.has(k)) senderMemory.set(k, new Map());
      senderMemory.get(k).set(business, { at: now, site });
    }
    if (senderMemory.size > MEMORY_MAX_KEYS) senderMemory.delete(senderMemory.keys().next().value);
  } catch {
    /* never blocks */
  }
}

/** Test hook. */
export function _resetRepeatMemory() {
  memory.clear();
  senderMemory.clear();
}
