/**
 * Roundhouse shared contact-form spam filter.
 *
 * This is the CONTENT layer. It runs in addition to the four standard layers
 * (honeypot, origin check, time token, basic content patterns) that live in
 * each client's /api/contact route — it does not replace them.
 *
 * Since 2.6.0 handleLead() WITHHOLDS a lead only on the email-domain and phone
 * blocklists. Every other match here (keywords, TLDs, gibberish, non-Latin) is
 * delivered to the client and flagged in the central log — see lead.js.
 *
 * Every rule here was derived from real spam submissions across Alpha Omega,
 * Newmans, and Indiana Flow. Before adding a term, check it against real leads:
 * words like "video", "website", "business" and "scope of work" all appear in
 * legitimate paying inquiries and must never be blocked.
 */

// The blocked-submission recorder lives alongside the filter so every consumer
// gets it from the same import. It never affects verdicts — it only writes them down.
export { logBlocked } from "./log-blocked.js";

// ── Email domains ────────────────────────────────────────────────
// Confirmed spam senders. Several have hit more than one client.
export const BLOCKED_EMAIL_DOMAINS = [
  "districtcleanservices.com", // "Ava Baker", DistrictClean cleaning-bid pitch (Power Construction), Philip 2026-12-29
  "rbmarketing.ca", // "Riley Barrette", Facebook/Instagram ads pitch (Gomez Landscaping), Philip 2026-12-29
  "markxmedia.agency", // "Tucker Cody", Mark X Media "30-Day Booked Pipeline Sprint" pitch (CM&M), Philip 2026-12-29
  "tradebookingdesk.com", // "Sebastian Grupp", GrowthEngine Digital pitch, new domain (7 Kings), Philip 2026-12-28
  "bizbuydave.com",
  "getdandynow.com",
  "dandyaisoftware.com",
  "vettedvas.com",
  "freeb2bdata.com", // Philip 2026-09-25
  "toptalentvas.com",
  "vasdirect.com",
  "virtualhelpdesk.pro",
  "virtualteamexpert.com",
  "threadproxy.com",
  "integribridge.com",
  "fringmail.com",
  "mailturk.xyz",
  "tidyhome.info", // guest-post pitch, IrriGators 2026-08-20
  "svarklar.com", // "AI employee" pitch, Newmans 2026-08-28 (covers mail.svarklar.com)
  "zacharyjackson.rocks", // Philip, 2026-09-17
  "hpmarketingpros.com", // Philip, 2026-09-28
  "decentgears.com", // Philip, 2026-09-28
  "caredogbest.com", // Philip, 2026-09-28 — widened from flick.caredogbest.com; covers every subdomain
  "helixnovabiotech.com", // Philip, 2026-09-28
  "netconeniterprise.com", // Philip, 2026-09-28
  "trustedvirtualteam.com", // Philip, 2026-09-28
  "getlevelcore.com", // Philip, 2026-09-28
  "aicontractor.shop", // Philip, 2026-09-28
  "freeb2bdata.org", // Philip, 2026-09-28
  "theprofessionalprofiles.com", // Philip, 2026-09-28
  "businesscoachvas.com", // Philip, 2026-09-28
  "getgatherup.com", // Philip, 2026-09-28
  "propageprofiles.com", // Philip, 2026-09-28
  "digitalmarketingvas.com", // Philip, 2026-09-28
  "virtualeaseservice.com", // Philip, 2026-09-28
  "broadtradegroups.com", // Philip, 2026-09-28
  "buildmyshoptech.com", // Philip, 2026-10-19
  "jadetradeapp.com", // Philip, 2026-10-19
  "jmailservice.com", // Philip, 2026-10-19
  "getproestimations.com", // Philip, 2026-10-19
  "melottogroup.com", // Philip, 2026-10-20
  "lifebaselabs.com", // Philip, 2026-10-20
  "spiritaerospace.com", // Philip, 2026-10-22
  "copyspire.com", // Philip, 2026-10-22
  "onehello.site", // Philip, 2026-10-22
  "mariasites.com", // Philip, 2026-10-22
  "werrex.com", // Philip, 2026-10-27
  "bangeshop.com", // Philip, 2026-10-28 — sender address or mentioned in the name/message
  "elokons.com", // Integrated Plumbing, Philip 2026-10-28
  "renaissancedatalabs.com", // Philip, 2026-10-30
  "ovbq.com", // Philip, 2026-10-30
  "trygeobit.com", // Philip, 2026-11-02
  "estudiantes.areandina.edu.co", // Philip, 2026-11-02 — the student-mail subdomain only, not the university
  "fronvia.com", // Philip, 2026-11-02
  "kenvix.online", // Philip, 2026-11-03
  "clarimart.com", // Philip, 2026-11-05
  "heylending.com", // Philip, 2026-11-09
  "engelsbergpartners.com", // Philip, 2026-11-09
  "hiberchat.com", // Philip, 2026-11-09 — ~16 submissions in an hour
  "generation-freedom.org", // Philip, 2026-11-10
  "porchlightsites.com", // Philip, 2026-11-19
  "tillerco.co", // "New York Savings" funding pitch from team.tillerco.co (Adair), Philip 2026-11-19
  "provenancedatalabs.com", // "film your crew for AI robot labs" pitch (Power Construction), Philip 2026-11-20
  // Same robot-footage pitch on rotating domains, all with (267) 489-2720 — Philip 2026-11-20.
  "medici55.com",
  "getfairhavendata.com",
  "whitmoredatapartners.com",
  "verconai.com", // "I built you a free demo site" pitch (Alpha Omega, Master Pro), Philip 2026-11-20
  "homeandbuildingbiz.com", // "excellent time to sell a business" broker pitch (CM&M), Philip 2026-11-20
  "ascendaisoftwaresolutions.com", // "Nico Cooper", Ascend after-hours/response-time pitch (2 Brothers), Philip 2026-11-29
  "bitwisebuilt.com", // "Anthony Williams", BitwiseBuilt website-build pitch (Alpha Omega), Philip 2026-11-28
  "datapallas.com", // "DataPallas Team", BI-software pitch (CM&M), Philip 2026-11-27 — sends from c.datapallas.com
  "yournewsagent.com.au", // "Tina Smith", paid link-placement pitch (Proverbs), Philip 2026-11-27
  "ridgepointba.com", // Ridgepoint Business Advisors broker pitch, "Tom Green" (Andrews), Philip 2026-11-25
  "agenticone.io", // "Joseph", Google-calls-plumbers "readiness assessment" pitch (Dam Plumber), Philip 2026-12-02
  "plainviewalliance.co", // "Lisa Ruiz", Calder Funding pitch from team.plainviewalliance.co (Make It Drain), Philip 2026-12-07
  "seoleads.me", // "Amanda Anderson", free website-audit pitch (Dam Plumber), Philip 2026-12-07
  "northfinancials.net", // "Janna North", generic services-inquiry template (Alpha Omega), Philip 2026-12-08
  "tokenbanditstudio.com", // "Marcus Ellison", "I built a new website for your business" pitch (IrriGators), Philip 2026-12-09
  "toplineleads.co", // "Terry L", "commercial landscaping partner" referral pitch (Gomez Landscaping), Philip 2026-12-11 — domain only, no phrases
  "wasdalegrowth.pro", // "Sam Holloway", "more local jobs from Google and ChatGPT" pitch (Adair), Philip 2026-12-14
  "anfluencemarketing.com", // "An Nguyen", "top 3 in 90 days, guaranteed" pitch (Simply Plumbing), Philip 2026-12-14
  "getgrowthenginedigital.com", // "Sebastian Grupp", "5-15 extra booked jobs a month" pitch (Indiana Flow), Philip 2026-12-14
  "northfoxdigital.com", // "Neil Fox", "I'm writing an article about your business" pitch (CM&M), Philip 2026-12-14
  "probidsinc.com", // "Adam Fred", Pro Bids Inc outsourced estimating/takeoffs pitch (The Dam Plumber), Philip 2026-12-14
  "getfamous.io", // "Ken Barton", "how you rank on ChatGPT" free AI-visibility analysis pitch (Alpha Omega), Philip 2026-12-15
  "zoomwings.co.uk", // "Christy Mark", targeted guest posts pitch (Two Brothers), Philip 2026-12-22
  "thevirtualestimation.com", // "Sarah Bennett", Virtual Estimation LLC takeoffs pitch (Master Pro), Philip 2026-12-22
  "franchisecreator.com", // "John Romney", Franchise Creator franchising pitch (Proverbs), Philip 2026-12-22
  // Philip, 2026-12-18 — pitches still reaching clients in the 2026-11-09..12-17 review:
  "tradewinleads.com", // "Mike Anwar", pay-per-lead / free-website pitch (2 Brothers, Master Pro, Indiana Flow)
  "signalsetbase.com", // "Sunny Gupta", free AI-ideas call (Adair)
  "ambaum.com", // "Chad Fisher", robots-learn-from-your-crew footage pitch (Newman's, Indiana Flow)
  "crewbury.com", // "Daniel Chaaban", logo-on-work-clothes pitch (Proverbs)
  "commoditopia.com", // "Anje Kruger", equipment-marketplace pitch (IrriGators)
  "ellisdrafting.com", // "Ellis Designs", AI voice receptionist pitch (The Dam Plumber)
  "virtualofficeansweringservice.com", // "Mike Hodges", answering-service pitch (Alpha Omega)
  "mobileasemodulars.com", // "Gina Medori", unfilled INQUIRY_MESSAGE template (Adair)
  "invincibldev.com", // "Deepak Amarnani", Google-ranking pitch (Simply Plumbing)
];

// Sender-domain SHAPES, for a spammer who buys a new domain for every batch. Tested against
// the whole domain of the sender address only, never the name or message. Logged as
// "email-domain". Keep each one anchored and as narrow as the evidence.
export const BLOCKED_EMAIL_DOMAIN_PATTERNS = [
  // The "New York Savings" / "Calder Funding" backing pitch, Philip 2026-12-07. Every one
  // seen came from team.<something>.co (tillerco, valemewsgroup, pelhamcounsel,
  // morrowhollins, mobileatelier, larchmontforum, plainviewalliance) while the names,
  // phones and wording changed. Accepted cost: a real customer on a team.<company>.co
  // address is withheld. Plain <company>.co, team.<company>.com and .co.uk are not matched.
  { label: "team.*.co", pattern: /^team\.[a-z0-9-]+\.co$/ },
];

// Individual spammer addresses on free mail providers, whose domain can't be blocked.
// Lowercase. Gmail ignores dots and "+tags", so for gmail.com those are ignored here too
// ("joanna.riggs3+x@gmail.com" is the same inbox). Withheld as the sender address or
// when written into the name or message.
export const BLOCKED_EMAILS = [
  "joannariggs3@gmail.com", // Philip, 2026-11-02
  "shaponhossen98@gmail.com", // "shapon", Google review-removal pitch (Indiana Flow), Philip 2026-11-27
  "m.sterling.pro@gmail.com", // "Sterling Mark", EmergencyPlumberVirginia.com domain sale (Newman's), Philip 2026-11-28
  "elmercornett15@gmail.com", // "Emma Wilson", vicecitybet.net casino link (Andrews), Philip 2026-11-28
  "vimleshkumar.team@gmail.com", // "Vimlesh Kumar", local-search/AI-visibility SEO pitch (IrriGators, CM&M), Philip 2026-12-02
  "petertachetto@gmail.com", // "Peter Tachetto", website/conversions pitch (IrriGators), Philip 2026-12-02
  "adamfrick.tradessales@gmail.com", // "Adam Frick", HedgeStone business-broker pitch (Andrews), Philip 2026-12-09
  "vectorcallpro.outreach@gmail.com", // "Brian Harris", VectorCall Pro pitch (Alpha Omega), Philip 2026-12-09
  "matthewlatman@gmail.com", // "Matthew Latman", auto-dialer pitch (Andrews, Make It Drain, CM&M in one night), Philip 2026-12-14
  "palomamunoz1988@yahoo.com", // "Paloma munoz", generic "share your portfolio" inquiry template (IrriGators), Philip 2026-12-14
  // Philip, 2026-12-18 review:
  "adamsxa@outlook.com", // "Adam Dominic", septic-calls / ChatGPT-visibility pitch (Alpha Omega)
  "richardmorris.com@gmail.com", // "Richard Morris", website-redesign pitch (IrriGators)
  "rachelwilsonrachel4@gmail.com", // "Rachel Wilson", free redesign-mockup pitch (IrriGators)
  "mvmarcovillarreal49@gmail.com", // "Marco Mkt", website design-audit pitch (Power Construction)
  "otpdavid655@gmail.com", // "elijah tasklon", "trust and enquiry gaps" website pitch (CM&M), Philip 2026-12-28
  "hawkinsd952@gmail.com", // "Hawkins Park", "request the document" phishing lure (Power Construction), Philip 2026-12-28
  "estimator.oliviagrace@gmail.com", // "Olivia Grace", outsourced-estimating pitch (Proverbs), Philip 2026-12-28
  "pamelasrodger@gmail.com", // "Pamela Rodger", free homepage-preview pitch (IrriGators), Philip 2026-12-28
  "abdulmateen02019@gmail.com", // "Abdul Basit", LocalAdsHouse Google Ads pitch (Alpha Omega), Philip 2026-12-28
  "alpharestorationllc@outlook.com", // "Alpha restoration llc", "sent you a document, click here" phishing lure (Indiana Flow), Philip 2026-12-29
  "boutslim58@gmail.com", // "Ralph Mobley", GoHighLevel affiliate pitch (Indiana Flow), Philip 2026-12-29
  "garrisonsakes@gmail.com", // "Garrison Sakes", bot whose message was "[object Object]" (Make It Drain), Philip 2026-12-29
  "pastacommerce@gmail.com", // "Danny Doan", missed-call receptionist pitch (Adair), Philip 2026-12-30
];

// Websites confirmed spammers promote. A lead that MENTIONS one of these (or any
// BLOCKED_EMAIL_DOMAINS entry) in its name or message is withheld, whatever address
// it was sent from. Bare domain, lowercase — subdomains and "www." are covered.
export const BLOCKED_SITES = [
  "gohighlevel.com", // affiliate sign-up links, "Ralph Mobley" (Indiana Flow), Philip 2026-12-29
  "localadshouse.com", // "Abdul Basit", Google Ads pitch (Alpha Omega), Philip 2026-12-28
  "adsmogul.com", // ad-agency pitch, Philip 2026-09-17
  "contractorsranked.com", // in the message body, Philip 2026-11-02
  "veraforma.fit", // VeraForma staff-fitness-app pitch (Andrews), Philip 2026-11-19
  "getlivedemo.com", // <business>.getlivedemo.com free-demo-site pitch from Tiago, Philip 2026-11-20
  "siteindex.live", // "List your site in Google's Search Index" pitch, Philip 2026-11-24
  "vicecitybet.net", // casino link, "Emma Wilson" (Andrews), Philip 2026-11-28
  "vectorcallpro.com", // "Brian Harris", VectorCall Pro AI-call/website pitch (Alpha Omega), Philip 2026-12-09
  "insaneleads.io", // InsaneLeads "1,000, 10,000 or 100,000 new businesses" pitch, rotating senders (Newman's, Indiana Flow, Power Construction), Philip 2026-12-18
];

// Bot template phrases. A submission with one of these ANYWHERE in a field a visitor
// types into — name, message or any extra field, whatever else is written around it —
// is withheld (case, punctuation and spacing ignored).
//
// A deliberate exception to "when in doubt, deliver it": Philip, 2026-09-21, after the
// bot kept tacking the business name on ("… by email — contact indiana flow.") and
// 2.11.0/2.11.1 let variants through. Only add a phrase here that is a confirmed bot
// template no customer would type word for word.
export const BLOCKED_MESSAGES = [
  // Indiana Flow + Alpha Omega, Sept 2026 — every one with a fake (202) 555-01xx phone.
  "I would like more information. Please contact me by email",
  // Philip, 2026-10-12 — newsletter sign-up bot; no plumbing site has a newsletter.
  "I'm interested in your newsletter. I want to stay informed",
  // Philip, 2026-10-27 — "company news" subscription bot, same family as the newsletter one.
  "I'm interested in company news. Please let me know when I am subscribed",
  // Philip, 2026-10-27 — SMS-style opt-out footer on bulk pitches.
  "To stop receiving these messages, reply STOP",
  // Philip, 2026-11-19 — Irrigators ×2 + Power Construction (from a Google Ads click), each
  // with the honeypot filled and the sender's own address after it.
  "I'm interested in your services. Please feel free to reach me via email",
  // Philip, 2026-11-19 — the Jo Riggs $195 explainer-video pitch, which rotates addresses.
  "an engaging video to explain what you do",
  // Philip, 2026-11-24 — the same pitch reworded (CM&M, as "Joanna Riggs").
  "an engaging video to explain or promote what you do",
  // Philip, 2026-11-24 — "New York Savings" funding pitch: 8 sites on 2026-11-23/24, a new
  // team.<word><word>.co address and a "do you guys still do <service>?" opener each time.
  "help with some backing of",
  "New York Savings, NYC",
  // Philip, 2026-11-24 — "List <your site> in Google's Search Index" (siteindex.live).
  "in Google's Search Index so it can be visible in web search results",
  // Philip, 2026-11-28 — casino link bot (Andrews): this line, then the link.
  "Lots of goodies are up for grabs",
  // Philip, 2026-12-18 — InsaneLeads mass outreach, a new sender name and address each time.
  "What if 1,000, 10,000 or 100,000 new businesses heard about you",
  "we sent this with our own system through Claude",
];

// Withheld ONLY when the form's JavaScript didn't run (2.58.0, Philip 2026-11-23). A real
// customer could type these words, but from a browser that runs the form; a script posting
// straight to the endpoint doesn't. Elsewhere "no JavaScript" alone is only a flag.
export const NO_JS_BLOCKED_MESSAGES = [
  // Newman's, 2026-11-20..23 — one IP, rotating names, phones and Gmail addresses, the number
  // written after the phrase. The keyboard-mash rule caught the first two; later ones
  // ("jvgjc", "msjsj99") slipped past it and were delivered, each costing two Resend emails.
  "I would like to schedule a consultation. Please call me at",
];

// Withheld keywords (Philip, 2026-09-22). Any of these as a whole word in the MESSAGE or a
// typed extra field — never the name ("Seo" is a Korean surname) — and the lead is not
// sent to the client, only recorded in the central sheet. A deliberate exception to
// deliver-when-in-doubt: Philip judged SEO/marketing pitches are never a client's lead.
export const BLOCKED_KEYWORDS = [
  "seo",
  "digital marketing",
  "vas 4 hire", // VA pitch, Philip 2026-09-23 — also matches "VAs4Hire"
  "virtual assistant",
  "virtual assistants",
  "wikipedia", // "get your business a Wikipedia page" pitch, Philip 2026-09-25
  "free b2b data", // Philip 2026-09-25 — also matches "FreeB2BData" and freeb2bdata.com
  "freelance writer", // content/guest-post pitch, Philip 2026-10-20
  "freelance writers",
  "true review", // TrueReview pitch, Philip 2026-10-21 — also matches "TrueReview"
  "fine touch marketing", // Philip 2026-10-26 — also matches "FineTouchMarketing"
  "ai receptionist", // KENVIX pitch to Dam Plumber, Philip 2026-10-27 — was a flag before
  "united marketing", // United Marketing LLC pitch, Philip 2026-11-05 — with or without "LLC", also "UnitedMarketing"
  "redesign mockup", // "I created a quick redesign mockup for you" pitch (Irrigators), Philip 2026-11-19
  "robotics companies pay", // "pay your workers to record their work for robots" pitch (Newman's), Philip 2026-11-19
  // Same robot-footage pitch, reworded (Power Construction, Philip 2026-11-20).
  "per accepted hour",
  "first person video", // also "first-person video"
  "sell a business in your industry", // business-broker pitch (CM&M), Philip 2026-11-20
  // Ridgepoint broker pitch (Andrews), Philip 2026-11-25 — delivered unflagged because it
  // said "sell their businesses", not "sell your business".
  "confidential business valuation",
  "what your business could sell for",
  // "Google negative review removal expert and positive review provider" (shapon, Indiana
  // Flow), Philip 2026-11-27 — delivered unflagged: a real browser, and no known wording.
  // Never bare "negative review" or "positive reviews": customers mention reviews.
  "negative review removal",
  "negative reviews removal",
  "remove negative reviews",
  "delete negative reviews",
  "negative reviews delete",
  "positive review provider",
  // Paid link-placement pitch, "Tina Smith" (Proverbs), Philip 2026-11-27 — delivered
  // unflagged: it named the client's own press release, and no guest-post wording.
  "contextual mentions",
  "niche relevant sites", // also "niche-relevant sites"
  "similar placements",
  // DataPallas BI-software pitch (CM&M), Philip 2026-11-27 — delivered unflagged.
  "report bursting",
  "pixel perfect reports", // also "pixel-perfect reports"
  "open source bi", // also "open-source BI"
  // BitwiseBuilt website-build pitch (Alpha Omega), Philip 2026-11-28 — delivered unflagged:
  // a real browser, a "still taking new customers?" opener, and a real mistake it spotted on
  // the site. Never bare "build sites" or "new customers": customers write both.
  "turn visitors into customers",
  "bitwise built", // also "BitwiseBuilt", in the message or as a company name
  // Exact-match domain sale, "Sterling Mark" (Newman's), Philip 2026-11-28 — delivered
  // unflagged. Never bare "domain" or "acquisition".
  "exact match domain", // also "exact-match domain"
  "acquiring this domain",
  "acquire this domain",
  // Ascend AI software pitch, "Nico Cooper" (2 Brothers), Philip 2026-11-29 — delivered
  // unflagged: posed as a question about after-hours calls and response time, closing
  // "Not a service request." That closing line is NOT on the list: an existing customer
  // with a billing question could write it. Never bare "after hours" either.
  "get back to web inquiries",
  "respond to web inquiries",
  "ascend ai software", // also "AscendAISoftware"
  // "Vimlesh Kumar" local-search/AI-visibility SEO pitch (IrriGators + CM&M, same template),
  // Philip 2026-12-02 — delivered unflagged: never says "SEO", "ranking around position 23"
  // instead of "rank higher". Never bare "ranking", "google maps" or "chatgpt": customers
  // write "found you on Google Maps" and "ChatGPT recommended you".
  "local search visibility",
  "ai engines",
  "citing you as a recommended",
  "rank across both google and ai",
  // "Peter Tachetto" website/conversions pitch (IrriGators), Philip 2026-12-02 — delivered
  // unflagged. Never bare "your website" or "your brand".
  "present your brand in a better light",
  "get more conversions",
  // "Joseph" (agenticone.io) "Google will call plumbers for you" pitch (Dam Plumber),
  // Philip 2026-12-02 — delivered unflagged. Never bare "on behalf of": a real lead opens
  // "Reaching out on behalf of our organization".
  "free readiness assessment",
  "on behalf of potential customers",
  // "Lisa Ruiz" Calder Funding pitch (Make It Drain), Philip 2026-12-07 — the New York Savings
  // sender with a new script, delivered unflagged. Never bare "family office", "partner
  // with", "not a pitch" or "right person to talk to": customers write all of them.
  "calder funding", // also "CalderFunding"
  "my family office is looking for",
  // "Amanda Anderson" (seoleads.me) free website-audit pitch (Dam Plumber), Philip 2026-12-07 —
  // delivered, flagged only for an autofilled honeypot: "SEO" was in the address, never the
  // message. Never bare "send you an audit" (a water-company audit), "checked your website
  // and found" (found your number) or "free of cost": customers write all of them.
  "local online visibility",
  "send you an audit and solutions",
  "checked your website and found a lot of errors",
  // "Janna North" (northfinancials.net) generic inquiry that fits any business (Alpha Omega),
  // Philip 2026-12-08 — delivered unflagged: a real browser and no pitch. Only the full
  // phrase. Never "dear sir/madam", "inquire about the services", "service packages" or
  // "pricing": customers write all of them.
  "requirements or procedures for getting started",
  // "Adam Frick" (HedgeStone) business-broker pitch (Andrews), Philip 2026-12-09 — delivered
  // unflagged: "represent buyers acquiring" and "considered selling", not "sell your business".
  // Never bare "acquiring", "buyers" or "considered selling": homeowners write all of them.
  "represent buyers acquiring",
  "hedgestone",
  // "Brian Harris" VectorCall Pro pitch (Alpha Omega), Philip 2026-12-09 — delivered unflagged.
  // Never bare "digital billboard" or "google reviews": customers write both.
  "vectorcall pro", // also "VectorCallPro"
  "revenue capture and new customer generation",
  // "Marcus Ellison" (tokenbanditstudio.com) "I built a new website for your business, 30 days
  // to try it" pitch (IrriGators), Philip 2026-12-09 — delivered unflagged. Never bare
  // "great reviews on google" or "new website": customers write both.
  "built a new website for your business",
  "the site is yours to keep",
  // "Christine Young" (tr.ivybrow.co) bookkeeping pitch in a P.S. under a "do you guys still
  // do drain cleaning?" opener (Simply Plumbing), Philip 2026-12-10 — delivered unflagged.
  // Never bare "cash flow", "cut taxes", "bookkeeping" or "cpa": customers write all of them.
  "steady books partners", // also "SteadyBooksPartners"
  "looks over the books for plumbers",
  "keep your current cpa",
  // Five pitches delivered unflagged 2026-12-12/13 (Philip, 2026-12-14), each from a real
  // browser with no listed wording. Only vendor-side phrases; the MUST_PASS cases keep the
  // customer versions of their parts ("found you on Google", "ChatGPT recommended you",
  // "top 3", "booked", "portfolio") deliverable.
  // "Sam Holloway" (wasdalegrowth.pro), Adair. Never bare "local jobs" or "chatgpt".
  "bring you more local jobs",
  "searching google and chatgpt for what you do",
  // "An Nguyen" (anfluencemarketing.com), Simply Plumbing. Never bare "top 3" or "guaranteed".
  "not showing up in the top 3",
  "into the top 3 google results",
  "based on your local competition",
  // "Sebastian Grupp" (getgrowthenginedigital.com), Indiana Flow. Never bare "booked jobs".
  "extra booked jobs a month",
  "get requests in waves",
  // "Matthew Latman" auto-dialer pitch, Andrews + Make It Drain + CM&M on 2026-12-13.
  // Never bare "auto dialer": "your auto-dialer keeps calling me" is a customer complaint.
  "auto dialer platform", // also "auto-dialer platform"
  "outbound dialer",
  // "Paloma munoz" generic inquiry template (IrriGators) — same family as "Janna North".
  // Never bare "portfolio", "areas of expertise" or "professional services".
  "contact details for further engagement",
  // "Neil Fox" (northfoxdigital.com) fake-article pitch, CM&M 2026-12-14. Never bare
  // "article" or "statement": "I read your article" / "my bank statement" are customers.
  "i write about interesting small businesses",
  "working on an article about",
  "a sentence or two as a statement",
  // "Adam Fred" / Pro Bids Inc (probidsinc.com) outsourced estimating pitch, The Dam Plumber
  // 2026-12-14. Never bare "takeoff", "Xactimate", "estimate" or "bid": a GC asking us to
  // bid off their takeoffs, or a homeowner with an adjuster's Xactimate estimate, is a job.
  "not a homeowner project",
  "outsource estimating",
  "extra estimating capacity",
  "missing bids because of workload",
  // Philip, 2026-12-22. "Sarah Bennett" / Virtual Estimation LLC (Master Pro) — same rule as
  // Pro Bids above: never bare "estimate", "takeoff", "plans" or "quote".
  "detailed quantity takeoffs",
  "all csi divisions",
  // "John Romney" / Franchise Creator (Proverbs). Never bare "franchise": "I own a
  // franchise restaurant and the kitchen drain is backed up" is a commercial job.
  "not a plumbing service request",
  "franchising your business",
  "franchise creator",
  // "Christy Mark" (zoomwings.co.uk) guest-post pitch (Two Brothers). Never bare "guest":
  // "the guest bathroom toilet runs" is a job.
  "targeted guest posts",
  "increase organic traffic",
  // "elijah tasklon" website-conversions pitch (CM&M), Philip 2026-12-28 — delivered
  // unflagged: a real browser and a tailored opener about the client's hours. Never bare
  // "booked jobs", "closed weekends", "emergency plumbers page" or "no obligation":
  // customers write all of them.
  "i help plumbing companies",
  "trust and enquiry gaps",
  "trust and inquiry gaps",
  "turn more visits into calls",
  // "Hawkins Park" fake deck project (Power Construction), Philip 2026-12-28 — a lure to get
  // the client to email back and open a "project proposal document". Delivered unflagged.
  // Never bare "proposal", "document", "job site", "correspondence" or "plans": GCs and
  // property managers write all of them.
  "entered on this form is for correspondence",
  "reply by email to request the document",
  "job site address in our project proposal document",
  // "Olivia Grace" outsourced-estimating pitch (Proverbs), Philip 2026-12-28 — delivered
  // unflagged: "accurate", not the listed "detailed", quantity takeoffs. Same rule as Pro
  // Bids: never bare "takeoff", "estimator" or "cost estimate".
  "team of professional estimators",
  "accurate quantity takeoffs",
  "with our estimating services",
  // "Pamela Rodger" free website-mockup pitch (IrriGators), Philip 2026-12-28 — delivered
  // unflagged. Never bare "homepage", "preview" or "free".
  "free homepage preview",
  "homepage preview for you",
  // "Abdul Basit" (localadshouse.com) Google Ads pitch (Alpha Omega), Philip 2026-12-28 —
  // delivered unflagged. Never bare "google ads" ("I saw your Google ads") or "interview".
  "you only pay me if you get results",
  "chance to help you grow your business",
  "local ads house", // also "LocalAdsHouse"
  // "Sebastian Grupp" again (7 Kings), Philip 2026-12-28 — new domain, number and script.
  // Never bare "not a quote request" or "local contractor": customers write both.
  "growth engine digital", // also "GrowthEngine Digital"
  "extra homeowner jobs",
  // "Tucker Cody" (markxmedia.agency) funnel/automation pitch (CM&M), Philip 2026-12-29 —
  // delivered unflagged: a tailored opener about the client's hours and cities. Never bare
  // "online booking", "review count", "emergency service" or "15-minute call": customers
  // write all of them.
  "mark x media", // also "MarkXMedia"
  "booked pipeline",
  "conversion landing funnel",
  "speed to lead automation", // also "speed-to-lead automation"
  // "Alpha restoration llc" (Indiana Flow), Philip 2026-12-29 — a quote request that fits any
  // business, with a "click here" document link. Same lure family as "Hawkins Park". Never bare
  // "document", "scope", "click here" or the company name: GCs and restoration firms send
  // real jobs.
  "document setting out our requirements",
  "your quote based on the scope it describes",
  // Three more delivered unflagged, Philip 2026-12-29.
  // "Ralph Mobley" GoHighLevel affiliate pitch (Indiana Flow). Never bare "not a service
  // request", "free trial" or "proposal": customers write all of them.
  "ai marketing system",
  "i earn commission if you sign up",
  // "Ava Baker" / DistrictClean Services (Power Construction). Never bare "cleaning",
  // "complimentary" or "bid": a cleaning company can need a plumber.
  "complimentary cleaning bid",
  "district clean services", // also "DistrictClean Services"
  "respond with stop to opt out", // also "optout"
  // "Riley Barrette" / rbmarketing (Gomez Landscaping). Never bare "facebook", "tire
  // kickers", "not looking for a quote" or "new year": customers write all of them.
  "rbmarketing", // one word on purpose: "rb marketing" run together would hit "superb marketing"
  "i run facebook and instagram ads for",
  "not chasing tire kickers",
  "leads from a single campaign",
  // "Danny Doan" missed-call receptionist pitch (Adair), Philip 2026-12-30. It never says
  // "AI receptionist", so that term missed it. Never bare "receptionist", "missed call",
  // "burst pipe", "not a customer" or "reply yes": customers write all of them.
  "about the ones you miss",
  "receptionist that answers every call",
  "answers every call you miss",
  "missing one of those calls a month",
  "reply no and i won't write again",
];

// TLDs no real customer sends from.
export const BLOCKED_TLDS = [".bid", ".xyz", ".top", ".click", ".loan"];

// Repeat offenders that rotate names and wording but reuse a number.
// Digits only — the checker strips formatting before comparing.
export const BLOCKED_PHONES = [
  "3072076448", // SEO spam: "Brown Miller" (Alpha Omega), "Anette Smith" (Newmans)
  "8058008141", // AdsMogul pitch, Philip 2026-09-17
  "5164186310", // Fine Touch Marketing, Philip 2026-10-26
  "2674892720", // robot-footage pitch, every domain/name it rotates through, Philip 2026-11-20
  "3075334552", // Tiago, getlivedemo.com free-demo-site pitch, Philip 2026-11-20
  "5168429665", // "Tom Green", Ridgepoint Business Advisors broker pitch (Andrews), Philip 2026-11-25
  "7372134820", // "DataPallas Team", BI-software pitch (CM&M), Philip 2026-11-27
  "2494494100", // "Tina Smith", paid link-placement pitch (Proverbs), Philip 2026-11-27
  "9179261831", // "shapon", Google review-removal pitch (Indiana Flow), Philip 2026-11-27
  "2792796964", // "Nico Cooper", Ascend pitch (2 Brothers), Philip 2026-11-29
  "9135070687", // "Sterling Mark", domain-sale pitch (Newman's), Philip 2026-11-28
  "7019976600", // "Vimlesh Kumar", local-search/AI-visibility SEO pitch (IrriGators, CM&M), Philip 2026-12-02
  "9497496499", // "Peter Tachetto", website/conversions pitch (IrriGators), Philip 2026-12-02
  "9493964455", // "Joseph", agenticone.io readiness-assessment pitch (Dam Plumber), Philip 2026-12-02
  "7163855541", // "Lisa Ruiz", Calder Funding pitch (Make It Drain), Philip 2026-12-07
  "7266105395", // "Amanda Anderson", seoleads.me website-audit pitch (Dam Plumber), Philip 2026-12-07
  "5102756331", // "Janna North", generic services-inquiry template (Alpha Omega), Philip 2026-12-08
  "8158638090", // "Adam Frick", HedgeStone business-broker pitch (Andrews), Philip 2026-12-09
  "8555006469", // "Brian Harris", VectorCall Pro pitch (Alpha Omega), Philip 2026-12-09
  "3057207894", // "Marcus Ellison", tokenbanditstudio.com website pitch (IrriGators), Philip 2026-12-09
  "8132966393", // "Sam Holloway", wasdalegrowth.pro pitch (Adair), Philip 2026-12-14
  "8057540701", // "An Nguyen", anfluencemarketing.com pitch (Simply Plumbing), Philip 2026-12-14
  "9293250130", // "Sebastian Grupp", getgrowthenginedigital.com pitch (Indiana Flow), Philip 2026-12-14
  "9495552121", // "Matthew Latman", auto-dialer pitch (Andrews, Make It Drain, CM&M), Philip 2026-12-14
  "8484442750", // "Paloma munoz", generic inquiry template (IrriGators), Philip 2026-12-14
  "9783557611", // "Neil Fox", northfoxdigital.com article pitch (CM&M), Philip 2026-12-14
  "3233520081", // "Adam Fred", probidsinc.com estimating pitch (The Dam Plumber), Philip 2026-12-14
  "3862967048", // "Sarah Bennett", Virtual Estimation LLC (Master Pro), Philip 2026-12-22
  "8002165112", // "John Romney", Franchise Creator (Proverbs), Philip 2026-12-22
  "9497046656", // "Mike Anwar", tradewinleads.com pitch (2 Brothers, Master Pro, Indiana Flow), Philip 2026-12-18
  "2062460430", // "Chad Fisher", robot-footage pitch (Newman's, Indiana Flow), Philip 2026-12-18
  "4378899728", // "elijah tasklon", "trust and enquiry gaps" website pitch (CM&M), Philip 2026-12-28
  "7137142149", // "Hawkins Park", "request the document" phishing lure (Power Construction), Philip 2026-12-28
  "6469304111", // "Olivia Grace", outsourced-estimating pitch (Proverbs), Philip 2026-12-28
  "8135570048", // "Pamela Rodger", free homepage-preview pitch (IrriGators), Philip 2026-12-28
  "7373782866", // "Abdul Basit", LocalAdsHouse Google Ads pitch (Alpha Omega), Philip 2026-12-28
  "8459350302", // "Sebastian Grupp", GrowthEngine Digital pitch (7 Kings), Philip 2026-12-28
  "3072185634", // "Tucker Cody", Mark X Media pitch (CM&M), Philip 2026-12-29
  "8702689108", // "Alpha restoration llc", "click here" document lure (Indiana Flow), Philip 2026-12-29
  "3136987632", // "Ralph Mobley", GoHighLevel affiliate pitch (Indiana Flow), Philip 2026-12-29
  "6097408422", // "Ava Baker", DistrictClean cleaning-bid pitch (Power Construction), Philip 2026-12-29
  "4168955820", // "Riley Barrette", rbmarketing ads pitch (Gomez Landscaping), Philip 2026-12-29
  "9873788700", // "Christy Mark", zoomwings.co.uk guest-post pitch (Two Brothers), Philip 2026-12-29
  "5712347044", // "Garrison Sakes", "[object Object]" bot (Make It Drain), Philip 2026-12-29
  "3462877121", // "Danny Doan", missed-call receptionist pitch (Adair), Philip 2026-12-30
];

// Repeat offenders by name. Matched against the NAME field only, as whole words in order
// (case, punctuation and spacing ignored), so "Hame Walls", "HAME WALLS." and
// "Hame Walls - Growth Team" are withheld but "Shame Walls" is not. Only full names —
// a lone first or last name would catch real customers.
export const BLOCKED_NAMES = [
  "sebastian grupp", // GrowthEngine Digital pitch, rotates domains and numbers (Indiana Flow, 7 Kings), Philip 2026-12-28
  "hame walls", // Philip, 2026-10-28
  "jo riggs", // explainer-video pitch, rotates joriggsvideo*/joannariggs* addresses, Philip 2026-11-19
  "joanna riggs", // same pitch under her full first name (CM&M), Philip 2026-11-24
  "vimlesh kumar", // local-search/AI-visibility SEO pitch, hit IrriGators + CM&M with one template, Philip 2026-12-02
  "matthew latman", // auto-dialer pitch, hit Andrews + Make It Drain + CM&M in one night, Philip 2026-12-14
];

// ── Keyword phrases ──────────────────────────────────────────────
// Matched case-insensitively against name + message, with word boundaries.
export const SPAM_PHRASES = {
  virtualAssistant: [
    // "virtual assistant"/"virtual assistants" moved to BLOCKED_KEYWORDS (withheld) 2026-09-23.
    "my advanced virtual intelligent system",
    "20 man team",
    "20-person team",
    "20 person team",
    "delegate to a human",
    "are you looking for help?",
    "offshore staff",
    "outsourcing team",
  ],
  businessAcquisition: [
    "interested in selling your",
    "buyers interested in purchasing",
    "selling your business",
    "sell your business",
    "purchasing businesses in your industry",
    // "open to selling" removed 2026-09-16: "we're open to selling the house after the repair".
  ],
  seoMarketing: [
    "rank better",
    "rank higher",
    "search engine optimization",
    "seo audit",
    "seo services",
    "backlinks",
    "link building",
    "guest post",
    "helped hundreds of businesses",
    "boost your rankings",
    // "first page of google" removed 2026-09-16: "found you on the first page of Google".
    "digital marketing agency",
    "more leads guaranteed",
    "lead generation service",
  ],
  // Guest-post / "let me write for you" pitches. These arrive from real people
  // with real phone numbers, so only the wording gives them away, and they
  // rotate domains constantly — the phrases matter more than the blocklist.
  //
  // Deliberately "write an article", never bare "article": a real customer
  // saying "I read your article about winterizing sprinklers" is a warm lead
  // and must get through. See the MUST_PASS case guarding exactly that.
  guestPosting: [
    "write an article",
    "write articles",
    "craft articles",
    "contribute an article",
    "contribute a post",
    "publish an article",
    "share an outline",
    "your readers would",
    "alternative topic",
    "write on a subject of your choice",
  ],
  videoBranding: [
    "explainer video",
    // "30/60 second video" removed 2026-09-16: "I can send a 30 second video of the leak".
    "voice-over",
    "visual identity",
    "brand identity",
    "logo design",
    "web design services",
    "redesign your website",
  ],
  // Vendor-side wording ONLY. Everything here must be something a homeowner would
  // never write.
  //
  // Seven phrases were REMOVED on 2026-08-31 after an audit found them blocking 6
  // of 12 natural customer opening lines: "i came across your website", "i just
  // visited your website", "came across your site", "noticed your website", "i
  // found you through your website", "found you through your google listing" and
  // "no obligation". Every one of those is exactly how a real customer opens a
  // contact form, and because rejection returns a fake success they vanished
  // without trace. Do not put them back — see the MUST_PASS cases guarding them.
  coldOutreach: [
    "quick zoom demo",
    // "reply yes and i" removed 2026-09-16: "please reply yes and I will send pictures".
    "didn't want to interrupt your workday",
    "what i do with your details",
  ],
  // AI / automation sales pitches. A newer genre than the rest of this list —
  // the SvarKlar pitch that reached Newmans on 2026-08-28 passed all five
  // layers because nothing here described it. These are all vendor-side
  // wording: a homeowner reporting a leak never uses any of them.
  //
  // Note what is NOT here: "would that be helpful?" was in the original pitch
  // but a real customer offering photos of a leak writes exactly that, so it
  // stays out. See the MUST_PASS case.
  aiAutomation: [
    "ai employee",
    "ai employees",
    // "ai receptionist" moved to BLOCKED_KEYWORDS (withheld) 2026-10-27.
    "ai voice agent",
    "ai chatbot",
    "ai agent for your business",
    "automating the office work",
    "automate the office work",
    "automate your office work",
    "without you needing to learn anything",
    "never miss another call",
    // "on autopilot" removed 2026-09-16: "our sprinklers run on autopilot but zone 3 is broken".
  ],
  offTopic: [
    "deneme bonusu",
    "bonus veren",
    "bahis",
    // "casino" removed 2026-09-16: a commercial kitchen AT a casino is a real job.
    "crypto",
    "bitcoin",
    "forex",
    "nato allies",
    "business loan",
    "merchant cash advance",
    "payday loan",
  ],
};

/**
 * Normalizes text so curly quotes and odd whitespace can't defeat a match.
 * Real spam in the data used ’ and “ ” — without this, phrases silently miss.
 */
function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Word-boundary match so "crypto" can't fire inside an unrelated word and
 * "seo audit" only matches as a phrase.
 */
function containsPhrase(haystack, phrase) {
  const escaped = escapeRegex(phrase);
  const prefix = /^\w/.test(phrase) ? "\\b" : "";
  const suffix = /\w$/.test(phrase) ? "\\b" : "";
  return new RegExp(`${prefix}${escaped}${suffix}`, "i").test(haystack);
}

/** The BLOCKED_EMAILS entry this address is (Gmail dots and "+tags" ignored), or null. */
function findBlockedEmail(address) {
  const canonical = (value) => {
    const [local = "", domain = ""] = String(value ?? "").trim().toLowerCase().split("@");
    if (domain === "gmail.com" || domain === "googlemail.com") {
      return `${local.split("+")[0].replace(/\./g, "")}@gmail.com`;
    }
    return `${local}@${domain}`;
  };
  const target = canonical(address);
  return BLOCKED_EMAILS.find((e) => canonical(e) === target) ?? null;
}

/**
 * A blocklisted domain or phone number mentioned in free text. Domains match on a
 * label boundary ("www.adsmogul.com", "https://AdsMogul.com/x") but not inside a
 * longer name ("notadsmogul.com"). Phone numbers match in any common US format.
 */
function findBlockedMention(text) {
  const value = String(text ?? "").toLowerCase();
  for (const address of value.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? []) {
    const hit = findBlockedEmail(address);
    if (hit) return hit;
  }
  for (const domain of [...BLOCKED_SITES, ...BLOCKED_EMAIL_DOMAINS]) {
    const re = new RegExp(`(^|[^a-z0-9-])${escapeRegex(domain)}(?![a-z0-9-]|\\.[a-z0-9])`);
    if (re.test(value)) return domain;
  }
  const phones = value.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g) ?? [];
  for (const raw of phones) {
    const digits = raw.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (BLOCKED_PHONES.includes(digits)) return digits;
  }
  return null;
}

/**
 * HTML or BBCode link markup — `<a href=…>`, `[url=…]`, `[link=…]`. Link-spam bots paste
 * it hoping the text gets published somewhere it renders; a person typing into a
 * contact form never writes it. Philip, 2026-09-18, after a Power Construction lead
 * carried ten `<a href=https://dog-house.sbs/>` casino links.
 *
 * @returns {string} the markup that matched, or "" when there is none.
 */
export function findLinkMarkup(text) {
  const m = String(text ?? "").match(/<a\s[^>]*href|\[(?:url|link)[=\]]/i);
  return m ? m[0] : "";
}

/** Letters, digits and single spaces only, so punctuation can't defeat an exact match. */
function bareWords(value) {
  return normalize(value).replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A BLOCKED_MESSAGES phrase anywhere in the text, on word boundaries.
 * @returns {string} the phrase that matched, or "".
 */
export function findBlockedTemplate(text, list = BLOCKED_MESSAGES) {
  const bare = ` ${bareWords(text)} `;
  if (!bare.trim()) return "";
  // A field holding nothing but "[object Object]" (Make It Drain 2026-12-18, Philip
  // 2026-12-29): a script that pasted a JavaScript object into the box. Our form only sends
  // the text a visitor typed and handleLead drops objects, so neither can produce it. The
  // whole line only: a customer may report "your form says [object Object]".
  if (/^[ \t]*\[object Object\][ \t]*$/im.test(String(text))) return "[object Object]";
  return list.find((m) => bare.includes(` ${bareWords(m)} `)) ?? "";
}

/**
 * A BLOCKED_NAMES entry in the name field, as whole words in order, or run together
 * ("HameWalls").
 * @returns {string} the name that matched, or "".
 */
export function findBlockedName(name) {
  const bare = ` ${bareWords(name)} `;
  if (!bare.trim()) return "";
  const squashed = bare.replace(/ /g, "");
  return (
    BLOCKED_NAMES.find((n) => {
      const bareN = bareWords(n);
      return bare.includes(` ${bareN} `) || squashed === bareN.replace(/ /g, "");
    }) ?? ""
  );
}

/**
 * A BLOCKED_KEYWORDS term as a whole word ("seo" never fires inside "Seoul").
 * @returns {string} the keyword that matched, or "".
 */
export function findBlockedKeyword(text, options = {}) {
  const multiWordOnly = options.multiWordOnly === true;
  const bare = ` ${bareWords(text)} `;
  if (!bare.trim()) return "";
  // A multi-word keyword also matches run together, so "VAs4Hire" and "VAs 4 Hire" both
  // hit. Single words are left alone: collapsing would fire "seo" inside another word.
  const squashed = bare.replace(/ /g, "");
  return (
    BLOCKED_KEYWORDS.find((k) => {
      const bareK = bareWords(k);
      // The NAME is only scanned for multi-word phrases: "Seo" is a Korean surname.
      if (multiWordOnly && !bareK.includes(" ")) return false;
      if (bare.includes(` ${bareK} `)) return true;
      return bareK.includes(" ") && squashed.includes(bareK.replace(/ /g, ""));
    }) ?? ""
  );
}

/**
 * Catches keyboard-mash submissions like "NAEWTRER365118NEYHRTGE" —
 * one long unbroken token mixing letters and digits, mostly uppercase.
 */
function looksLikeGibberish(raw) {
  const value = String(raw ?? "").trim();
  if (value.length < 12 || /\s/.test(value)) return false;
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return false;

  const letters = value.replace(/[^A-Za-z]/g, "");
  if (letters.length < 6) return false;

  const upperRatio = (letters.match(/[A-Z]/g) || []).length / letters.length;
  return upperRatio > 0.7;
}

/**
 * @param {{name?: string, email?: string, phone?: string, message?: string}} input
 * @returns {{blocked: boolean, reason?: string, rule?: string}}
 */
export function checkSpam(input = {}) {
  const { name = "", email = "", phone = "", message = "" } = input;

  const emailNorm = normalize(email);
  if (emailNorm.includes("@")) {
    const domain = emailNorm.split("@").pop() ?? "";

    const hitDomain = BLOCKED_EMAIL_DOMAINS.find(
      (d) => domain === d || domain.endsWith(`.${d}`)
    );
    if (hitDomain) {
      return { blocked: true, rule: "email-domain", reason: hitDomain };
    }

    const hitPattern = BLOCKED_EMAIL_DOMAIN_PATTERNS.find((p) => p.pattern.test(domain));
    if (hitPattern) {
      return { blocked: true, rule: "email-domain", reason: hitPattern.label };
    }

    const hitEmail = findBlockedEmail(emailNorm);
    if (hitEmail) {
      return { blocked: true, rule: "email-address", reason: hitEmail };
    }

    const hitTld = BLOCKED_TLDS.find((tld) => domain.endsWith(tld));
    if (hitTld) {
      return { blocked: true, rule: "email-tld", reason: hitTld };
    }
  }

  // A leading 1 is dropped, as the form does: "12494494100" is the same number.
  const phoneDigits = String(phone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  if (phoneDigits && BLOCKED_PHONES.includes(phoneDigits)) {
    return { blocked: true, rule: "phone", reason: phoneDigits };
  }

  const blockedName = findBlockedName(name);
  if (blockedName) return { blocked: true, rule: "blocked-name", reason: blockedName };

  // A blocklisted site or number written INTO the name or message. Spammers put
  // their own number in the text and a real one in the phone field.
  const mention = findBlockedMention(`${name} ${message}`);
  if (mention) return { blocked: true, rule: "mention", reason: mention };

  const markup = findLinkMarkup(`${name} ${message}`);
  if (markup) return { blocked: true, rule: "link-markup", reason: markup };

  const template = findBlockedTemplate(`${name}\n${message}`);
  if (template) return { blocked: true, rule: "template", reason: template };

  const keyword = findBlockedKeyword(message) || findBlockedKeyword(name, { multiWordOnly: true });
  if (keyword) return { blocked: true, rule: "blocked-keyword", reason: keyword };

  // Name and message only. Never scan the phone or email for keywords —
  // an address or company name in an email would cause false positives.
  const haystack = normalize(`${name} ${message}`);
  for (const [category, phrases] of Object.entries(SPAM_PHRASES)) {
    const hit = phrases.find((phrase) => containsPhrase(haystack, normalize(phrase)));
    if (hit) {
      return { blocked: true, rule: `keyword:${category}`, reason: hit };
    }
  }

  if (looksLikeGibberish(name) || looksLikeGibberish(message)) {
    return { blocked: true, rule: "gibberish", reason: "unreadable name or message" };
  }

  return { blocked: false };
}

// ── Layer 3: origin / referer ────────────────────────────────────
// Lived inline and identical in all 17 contact routes until 2026-09-08. It is here
// so the referer rule below only had to be written once.

/** A referer pointing at an API endpoint is never a real form submission. */
function isApiReferer(referer) {
  try {
    return new URL(referer).pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

/**
 * Layer 3. A header must be PRESENT and allowlisted — "validate only if present"
 * lets a script that omits the header skip the check entirely (the 2026-08-14
 * bypass). Browsers send Origin on fetch() POSTs and Referer on native form posts,
 * so a genuine submission always carries at least one.
 *
 * The referer must also not point at an API path. A browser posting a form sends
 * the PAGE as the referer; sqlmap and friends send the endpoint they are hammering.
 * On 2026-09-08 that was the only thing separating 66 injection probes from a real
 * submission: blank Origin, and `Referer: https://www.indianaflow.com/api/contact`.
 * They passed this layer on the domain match and were only stopped further down, at
 * a layer that emailed on every hit.
 *
 * @param {object} input
 * @param {string} input.origin   The Origin header, "" when absent.
 * @param {string} input.referer  The Referer header, "" when absent.
 * @param {string[]} input.allowed Domain fragments, e.g. ["example.com", "localhost", ".vercel.app"].
 *        ALWAYS keep ".vercel.app" — client sites live on their preview URL for the
 *        whole build-and-review period, and every rejection returns a fake success,
 *        so an over-tight allowlist silently discards real leads and looks fine.
 * @returns {{ok: boolean, reason: string}}
 */
export function checkOrigin(input = {}) {
  const origin = String(input.origin ?? "");
  const referer = String(input.referer ?? "");
  const allowed = input.allowed ?? [];

  const originOk = origin !== "" && allowed.some((a) => origin.includes(a));
  const refererOk =
    referer !== "" && allowed.some((a) => referer.includes(a)) && !isApiReferer(referer);

  if (originOk || refererOk) return { ok: true, reason: "" };
  return {
    ok: false,
    reason: `origin="${origin}" referer="${referer}"${
      referer !== "" && isApiReferer(referer) ? " (referer is an API path)" : ""
    }`,
  };
}

// ── Layer 4: content patterns ────────────────────────────────────

/**
 * Layer 4. Bot-typical content: an undialable phone, a URL in a text field, or
 * non-Latin script.
 *
 * Each returns its OWN layer name rather than a shared "content". They behave
 * nothing alike: "phone under 7 digits" is the highest-volume and lowest-value rule
 * in the whole filter (66 of 66 sqlmap probes on 2026-09-08, and a submission with
 * no dialable number is not a rescuable lead either way), while a URL or Cyrillic
 * false positive is a real customer worth chasing the same day. Merged under one
 * label there was no way to treat them differently.
 *
 * @param {object} input
 * @param {boolean} [input.nonLatin=true] Whether Cyrillic/Greek is a spam signal.
 *        True for every current Roundhouse client — they are English-language US
 *        service businesses. Set false for a client with a multilingual customer
 *        base, where this would block real people.
 * @returns {{blocked: boolean, layer?: string, reason?: string}}
 */
export function checkContent(input = {}) {
  const name = input.name ?? "";
  const message = input.message ?? "";
  const haystack = `${name} ${message}`;
  const phoneDigits = String(input.phone ?? "").replace(/\D/g, "");
  const nonLatin = input.nonLatin !== false;
  // handleLead() passes true: links are allowed in the message (Philip, 2026-09-16), and
  // a link in the name is a visible validation error there, not a silent block. Routes
  // not yet migrated keep the old behaviour.
  const allowMessageUrls = input.allowMessageUrls === true;

  if (phoneDigits.length < 7) {
    return { blocked: true, layer: "content:short-phone", reason: "phone under 7 digits" };
  }
  const urlHaystack = allowMessageUrls ? name : haystack;
  if (/https?:\/\/|www\./i.test(urlHaystack)) {
    return { blocked: true, layer: "content:url", reason: allowMessageUrls ? "url in name" : "url in name or message" };
  }
  if (nonLatin && /[\u0400-\u04FF\u0370-\u03FF]/.test(haystack)) {
    return { blocked: true, layer: "content:non-latin", reason: "non-Latin script" };
  }
  return { blocked: false };
}

export default checkSpam;
