/**
 * Regression tests built from REAL submission PATTERNS in the client lead sheets.
 *
 * MUST_BLOCK holds real spam wording. MUST_PASS holds real customer wording —
 * several deliberately contain words a naive filter would catch ("video",
 * "website", "business", "scope of work").
 *
 * PRIVACY: customer names, emails, phone numbers and street addresses are
 * anonymized. Only the message wording is real, because that is what the filter
 * actually matches on. Spammer domains are kept verbatim — they are the published
 * blocklist in index.js and are spam infrastructure, not private individuals.
 *
 * Run with: npm test
 */

import { checkSpam, checkOrigin, checkContent } from "./index.js";

const MUST_BLOCK = [
  {
    label: "blocked name: Hame Walls (Philip, 2026-10-28)",
    name: "Hame Walls", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi, I need a quote for a water heater replacement.",
  },
  {
    label: "blocked name run together: HameWalls",
    name: "HameWalls", email: "sender@gmail.com", phone: "5551234567",
    message: "Can someone call me back today?",
  },
  {
    label: "bot template message — Indiana Flow, Sept 2026",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "I would like more information. Please contact me by email",
  },
  {
    label: "bot template + business name — Indiana Flow, 2026-09-21",
    name: "Joseph Miller", email: "sender@mac.com", phone: "(202) 555-0120",
    message: "I would like more information. Please contact me by email — contact indiana flow.",
  },
  {
    label: "bot template + business name — Alpha Omega, 2026-09-21",
    name: "Daniel Wilson", email: "sender@gmail.com", phone: "(202) 555-0166",
    message: "I would like more information. Please contact me by email — contact alpha omega plumbing.",
  },
  {
    label: "bot template in the middle of a long message",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hello! I would like more information, please contact me by email. We have a slab leak under the kitchen and the water bill doubled last month.",
  },
  {
    label: "newsletter bot template (Philip, 2026-10-12)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi! I'm interested in your newsletter. I want to stay informed. Thank you.",
  },
  {
    label: "newsletter bot template, curly apostrophe and no greeting",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "I’m interested in your newsletter.  I want to stay informed!",
  },
  {
    label: "company news subscription bot template (Philip, 2026-10-27)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi! I'm interested in company news. Please let me know when I am subscribed. Please send me news and updates by email.",
  },
  {
    label: "company news bot template, curly apostrophe and no greeting",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "I’m interested in company news.  Please let me know when I am subscribed!",
  },
  {
    label: "SEO alone in a message (Philip, 2026-09-22)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi, I can get you more calls with local SEO. Can we talk this week?",
  },
  {
    label: "digital marketing in a message (Philip, 2026-09-22)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "We are a Digital-Marketing firm helping plumbers grow.",
  },
  {
    label: "VAs 4 Hire pitch in the message (Philip, 2026-09-23)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "VAs 4 Hire can staff your front desk for $6/hour.",
  },
  {
    label: "VAs4Hire run together, in the name field",
    name: "VAs4Hire Team", email: "sender@gmail.com", phone: "5551234567",
    message: "Can we send over some candidate profiles?",
  },
  {
    label: "virtual assistant pitch (Philip, 2026-09-23)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Our Virtual Assistants handle scheduling and dispatch for contractors.",
  },
  {
    label: "Wikipedia page pitch (Philip, 2026-09-25)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Your company qualifies for a Wikipedia page. We write and publish it for you.",
  },
  {
    label: "FreeB2BData in the message (Philip, 2026-09-25)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Get 10,000 verified contractor leads at FreeB2BData.com today.",
  },
  {
    label: "freelance writer pitch (Philip, 2026-10-20)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi, I'm a freelance writer and would love to contribute blog posts to your site.",
  },
  {
    label: "freelance writers, plural, hyphenated",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Our team of Freelance-Writers can keep your blog updated every week.",
  },
  {
    label: "TrueReview pitch (Philip, 2026-10-21)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi! TrueReview helps local businesses collect more reviews on autopilot.",
  },
  {
    label: "True Review, spaced",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "With True Review you can double your Google rating in 30 days.",
  },
  {
    label: "TrueReview as the name",
    name: "TrueReview", email: "sender@gmail.com", phone: "5551234567",
    message: "Quick question about your reviews.",
  },
  {
    label: "Fine Touch Marketing pitch (Philip, 2026-10-26)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi, this is Fine Touch Marketing — we help plumbers get more calls.",
  },
  {
    label: "FineTouchMarketing, run together",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Visit FineTouchMarketing to see our packages.",
  },
  {
    label: "Fine Touch Marketing as the name",
    name: "Fine Touch Marketing", email: "sender@gmail.com", phone: "5551234567",
    message: "Quick question about your website.",
  },
  {
    label: "United Marketing LLC pitch (Philip, 2026-11-05)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Hello, I'm reaching out from United Marketing LLC about getting you more calls.",
  },
  {
    label: "United Marketing, LLC with punctuation",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "United Marketing, LLC can help your business grow.",
  },
  {
    label: "UnitedMarketing, run together",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Visit UnitedMarketing for our plans.",
  },
  {
    label: "United Marketing LLC as the name",
    name: "United Marketing LLC", email: "sender@gmail.com", phone: "5551234567",
    message: "Quick question about your website.",
  },
  {
    label: "melottogroup.com sender address (Philip, 2026-10-20)",
    name: "Redacted Sender", email: "info@melottogroup.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "lifebaselabs.com sender address (Philip, 2026-10-20)",
    name: "Redacted Sender", email: "hello@mail.LifeBaseLabs.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "spiritaerospace.com sender address (Philip, 2026-10-22)",
    name: "Redacted Sender", email: "info@SpiritAerospace.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "copyspire.com sender address (Philip, 2026-10-22)",
    name: "Redacted Sender", email: "hello@mail.copyspire.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "onehello.site sender address (Philip, 2026-10-22)",
    name: "Redacted Sender", email: "info@OneHello.site", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "mariasites.com sender address (Philip, 2026-10-22)",
    name: "Redacted Sender", email: "hello@mail.mariasites.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "FreeB2BData as the name",
    name: "FreeB2BData", email: "sender@gmail.com", phone: "5551234567",
    message: "Can we send over a sample list?",
  },
  {
    label: "AI receptionist pitch (KENVIX → Dam Plumber, Philip 2026-10-27)",
    name: "Sam Ashborn", email: "sam.hark.tasks@mailbox.org", phone: "8728709495",
    message: "Saw you're a family-owned plumber out of Boulder City, NV. I'm Sam with KENVIX. Ava's a 24/7 AI receptionist that answers every call, books the job and sends you the details. Reply here and I'll set it up.",
  },
  {
    label: "AI receptionist run together",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Try our AIReceptionist free for 14 days.",
  },
  {
    label: "werrex.com sender address (Philip, 2026-10-27)",
    name: "Redacted Sender", email: "sales@werrex.com", phone: "5551234567",
    message: "We help home service companies get more booked jobs every month.",
  },
  {
    label: "werrex.com mentioned in the message, sent from gmail",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Can we talk this week? See www.werrex.com for what we do.",
  },
  {
    label: "reply STOP opt-out footer (Philip, 2026-10-27)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "We can get your trucks wrapped for half price this month. To stop receiving these messages, reply STOP.",
  },
  {
    label: "reply STOP footer, lowercase and no punctuation",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Quick question about your fleet. to stop receiving these messages reply stop",
  },
  {
    label: "freeb2bdata.com sender address",
    name: "Redacted Sender", email: "sales@freeb2bdata.com", phone: "5551234567",
    message: "Quick question about your customer list.",
  },
  {
    label: "hpmarketingpros.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@hpmarketingpros.com", phone: "5551234567",
    message: "Do you have time for a quick call this week?",
  },
  {
    label: "decentgears.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "sales@DecentGears.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "flick.caredogbest.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@flick.caredogbest.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "info@caredogbest.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@caredogbest.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "info@mail.caredogbest.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@mail.caredogbest.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "info@helixnovabiotech.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@helixnovabiotech.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "netconeniterprise.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@netconeniterprise.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "trustedvirtualteam.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@trustedvirtualteam.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "getlevelcore.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@getlevelcore.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "aicontractor.shop sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@aicontractor.shop", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "freeb2bdata.org sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@freeb2bdata.org", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "theprofessionalprofiles.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@theprofessionalprofiles.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "businesscoachvas.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@businesscoachvas.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "getgatherup.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@getgatherup.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "propageprofiles.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@propageprofiles.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "digitalmarketingvas.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@digitalmarketingvas.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "virtualeaseservice.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@virtualeaseservice.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "broadtradegroups.com sender address (Philip, 2026-09-28)",
    name: "Redacted Sender", email: "info@broadtradegroups.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "buildmyshoptech.com sender address (Philip, 2026-10-19)",
    name: "Redacted Sender", email: "info@buildmyshoptech.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "jadetradeapp.com sender address (Philip, 2026-10-19)",
    name: "Redacted Sender", email: "info@jadetradeapp.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "jmailservice.com sender address (Philip, 2026-10-19)",
    name: "Redacted Sender", email: "info@jmailservice.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "getproestimations.com sender address (Philip, 2026-10-19)",
    name: "Redacted Sender", email: "info@getproestimations.com", phone: "5551234567",
    message: "Need a quote for a water heater.",
  },
  {
    label: "bot template in the name field",
    name: "I would like more information please contact me by email", email: "sender@gmail.com", phone: "5551234567",
    message: "Need a quote",
  },
  {
    label: "bot template message — different case/punctuation/spacing",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "  i would like more information,  please contact me by email. ",
  },
  {
    label: "casino link spam with <a href> markup — Power Construction, 2026-09-18",
    name: "Nouicap",
    email: "nfwmcukf@bientotmail.com",
    phone: "12167870000",
    message: "<a href=https://dog-house.sbs/>dog house megaways</a> https://dog-house.sbs",
  },
  {
    label: "VA/MAVIS pitch (blocked domain)",
    name: "Redacted Sender",
    email: "sender@vettedvas.com",
    message:
      "Hi, I’m reaching out because we offer Virtual Assistants that utilize our custom built AI tool, MAVIS (My Advanced Virtual Intelligent System), that easily replaces a 20 man team.",
  },
  {
    label: "VA/MAVIS pitch (different domain, same campaign)",
    name: "Redacted Sender",
    email: "sender@toptalentvas.com",
    message:
      "MAVIS is designed to handle the workload of a 20‑person team—covering marketing, admin, prospecting, design, video, and accounting.",
  },
  {
    label: "VA/MAVIS pitch (third domain)",
    name: "Redacted Sender",
    email: "sender@virtualteamexpert.com",
    message: "We built MAVIS (My Advanced Virtual Intelligent System). Are you looking for more leads?",
  },
  {
    label: "VA/MAVIS from a clean gmail — keyword must catch it alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "We offer Virtual Assistants that utilize our custom built AI tool, MAVIS, that easily replaces a 20 man team. Are you looking for help?",
  },
  {
    label: "Guest-post pitch (blocked domain) — IrriGators, 2026-08-20",
    name: "Redacted Sender",
    email: "sender@tidyhome.info",
    phone: "5555034088",
    message:
      "Hello, Can I write an article for your website that speaks directly to freelancers, contractors, and gig workers who own a home?",
  },
  {
    label: "Guest-post pitch from a clean gmail — keyword must catch it alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "I believe your readers would find this a timely and genuinely useful resource, and I'd be glad to share an outline or a draft whenever it's convenient for you.",
  },
  {
    label: "Guest-post pitch — the P.S. variant, no other tell",
    name: "Redacted Sender",
    email: "sender@outlook.com",
    phone: "5559876543",
    message:
      "If you'd like to propose an alternative topic, please feel free. I am more than willing to write on a subject of your choice.",
  },
  {
    label: "Business acquisition (blocked domain)",
    name: "Redacted Sender",
    email: "sender@bizbuydave.com",
    message: "Hello, are you interested in selling your Cesspool Business?",
  },
  {
    label: "Business acquisition from clean gmail — keyword alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message: "Hello, are you interested in selling your Plumbing Business?",
  },
  {
    label: "Buyers-interested pitch",
    name: "Redacted Sender",
    email: "sender@integribridge.com",
    message:
      "I have several buyers interested in purchasing businesses in your industry. Are you interested in selling? Let's set up a call.",
  },
  {
    label: "SEO cold pitch — keyword alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "Great looking website! But a quick check shows it’s missing from key Google results. I’ve helped hundreds of businesses rank better",
  },
  {
    label: "Repeat offender — known phone, different name each time",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "3072076448",
    message: "Gould St",
  },
  {
    label: "Video production pitch",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "Our videos cost just $195 (USD) for a 30 second video ($239 for 60 seconds) and include a full script, voice-over and video.",
  },
  {
    label: "Branding pitch",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "The business feels solid, but the visual identity doesn't feel fully aligned yet. Things like the logo, colors, and overall style could work together more consistently.",
  },
  {
    label: "Lead-gen pitch (blocked domain)",
    name: "Redacted Sender",
    email: "sender@threadproxy.com",
    message: "We help HVAC companies fix the gap where website and form leads come in but never turn into booked jobs.",
  },
  {
    label: "Cold outreach with curly apostrophe — normalization must handle it",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message: "Hi there, didn’t want to interrupt your workday with a call, so I'm leaving this here.",
  },
  {
    label: "AI-tool spam (blocked domain)",
    name: "Redacted Sender",
    email: "sender@getdandynow.com",
    message: "9891 Irvine Center Drive, Suite #200",
  },
  {
    label: "Turkish gambling spam",
    name: "Redacted Sender",
    email: "sender@mailturk.xyz",
    message: "Şu sıralar deneme bonusu veren siteler hakkında inanılmaz bir bilgi kirliliği var.",
  },
  {
    label: "Turkish gambling from clean domain — keyword alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message: "deneme bonusu veren siteler hakkinda bilgi, bahis",
  },
  {
    label: "Gibberish keyboard mash",
    name: "NAEWTRER365118NEYHRTGE",
    email: "sender@gmail.com",
    phone: "5551234567",
    message: "MERYTRH365118MAMYJRTH",
  },
  {
    label: "Off-topic news spam",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "The US president raged at NATO allies over defense spending in meeting with the German chancellor",
  },
  {
    label: "AI-employee pitch (blocked domain) — Newmans, 2026-08-28",
    name: "Frederik Redacted",
    email: "sender@mail.svarklar.com",
    phone: "+45 91 60 04 23",
    message:
      "If I could get you more time, by automating the office work, without you needing to learn anything, would that be helpful? SvarKlar - An AI employee for your business.",
  },
  {
    label: "AI-employee pitch from a clean gmail — keyword must catch it alone",
    name: "Redacted Sender",
    email: "sender@gmail.com",
    phone: "5551234567",
    message:
      "If I could get you more time, by automating the office work, would that be helpful? An AI employee for your business. I found you through your website and your Google listing.",
  },
  {
    label: "AI-employee pitch — the privacy-line variant, no other tell",
    name: "Redacted Sender",
    email: "sender@outlook.com",
    phone: "5559876543",
    message: "I found you through your website and your Google listing. What I do with your details: example.com/privacy",
  },
  {
    label: "AdsMogul — site mentioned in the message, clean gmail (2026-09-17)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Want more calls this month? See what we did for other contractors at www.AdsMogul.com",
  },
  {
    label: "AdsMogul — link with https and a path",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Details here: https://adsmogul.com/plumbers",
  },
  {
    label: "AdsMogul — their number in the message, a clean one in the field",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Call or text me at (805) 800-8141 to talk.",
  },
  {
    label: "AdsMogul — their number in the phone field",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "805-800-8141",
    message: "Quick question about your ads.",
  },
  {
    label: "Fine Touch Marketing — their number in the phone field (2026-10-26)",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "(516) 418-6310",
    message: "Quick question about your website.",
  },
  {
    label: "Fine Touch Marketing — their number in the message",
    name: "Redacted Sender", email: "sender@gmail.com", phone: "5551234567",
    message: "Call me back at 516-418-6310 when you have a minute.",
  },
  {
    label: "zacharyjackson.rocks email domain (2026-09-17)",
    name: "Zachary Jackson", email: "zach@zacharyjackson.rocks", phone: "5551234567",
    message: "Hi there",
  },
  // Five pitches delivered unflagged 2026-12-12/13 (Philip, 2026-12-14). The phrase-only
  // cases come from a fresh gmail address and number, so the wording alone must catch them.
  {
    label: "Sam Holloway pitch as sent (Adair, 2026-12-13)",
    name: "Sam Holloway", email: "sam@wasdalegrowth.pro", phone: "+18132966393",
    message: "Hi, we can bring you more local jobs from people searching Google and ChatGPT for what you do. Want me to show you how? Thanks, Sam",
  },
  {
    label: "Sam Holloway wording only",
    name: "Sam", email: "sender@gmail.com", phone: "5551234567",
    message: "We can bring you more local jobs from people searching Google and ChatGPT for what you do.",
  },
  {
    label: "An Nguyen top-3 pitch as sent (Simply Plumbing, 2026-12-13)",
    name: "An Nguyen", email: "thienan@anfluencemarketing.com", phone: "8057540701",
    message: "Hi,\n\nI noticed you're currently not showing up in the top 3 in Murfreesboro for plumbers.\n\nI help local businesses get into the top 3 Google results within 90 days - guaranteed.\n\nBased on your local competition, I'm confident I can do the same for you.\n\nCan I send a 2-minute video showing exactly how I'd do this for you?",
  },
  {
    label: "An Nguyen wording only",
    name: "An", email: "sender@gmail.com", phone: "5551234567",
    message: "You're not showing up in the top 3 in Nashville. I get businesses into the top 3 Google results.",
  },
  {
    label: "Sebastian Grupp pitch as sent (Indiana Flow, 2026-12-13)",
    name: "Sebastian Grupp", email: "hello@getgrowthenginedigital.com", phone: "929-325-0130",
    message: "Hi, Sebastian here. A lot of contractors are great at the work but get requests in waves. We help contractors in your area get 5-15 extra booked jobs a month. Worth a quick chat? You can reach me at hello@getgrowthenginedigital.com. No worries if it's not for you. Thanks, Sebastian",
  },
  {
    label: "Sebastian Grupp wording only",
    name: "Seb", email: "sender@gmail.com", phone: "5551234567",
    message: "Contractors get requests in waves. We get you 5-15 extra booked jobs a month.",
  },
  {
    label: "Matthew Latman auto-dialer pitch as sent (Andrews, Make It Drain, CM&M, 2026-12-13)",
    name: "Matthew Latman", email: "matthewlatman@gmail.com", phone: "9495552121",
    message: "Does your outbound appointment-setting and sales team have the best possible connection rate?\n\nOur auto-dialer platform can ensure that your team is maximizing their time doing outreach by only connecting with live people who are ready to speak and if already answered the phone. With up to 10 channels per available agent, this platform turns your team into a workhorse! \n\nI'd love to show you our system. Please reply to this message or send an email to matthewlatman@gmail.com so I can share more about our outbound dialer solution!",
  },
  {
    label: "Matthew Latman from a new address and number, name only",
    name: "Matthew Latman", email: "m.latman2@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Latman's dotted gmail address in the message",
    name: "Matt", email: "sender@gmail.com", phone: "5551234567",
    message: "Email me at matthew.latman@gmail.com",
  },
  {
    label: "Auto-dialer wording only",
    name: "Matt", email: "sender@gmail.com", phone: "5551234567",
    message: "Our autodialer platform and outbound dialer can help your team.",
  },
  {
    label: "Paloma munoz inquiry template as sent (IrriGators, 2026-12-12)",
    name: "Paloma munoz", email: "palomamunoz1988@yahoo.com", phone: "18484442750",
    message: "Good day,\n\nI\u2019m reaching out to inquire about your professional services. I would appreciate it if you could share your portfolio, areas of expertise, and contact details for further engagement.\n\nThank you. I look forward to hearing from you.",
  },
  {
    label: "Paloma inquiry wording only",
    name: "Maria Lopez", email: "sender@yahoo.com", phone: "5551234567",
    message: "Please share your portfolio, areas of expertise, and contact details for further engagement.",
  },
  {
    label: "Neil Fox article pitch as sent (CM&M, 2026-12-14)",
    name: "Neil Fox", email: "neilfox@northfoxdigital.com", phone: "+1 (978) 355-7611",
    message: "Hi, my name is Neil Fox. I write about interesting small businesses, and I am working on an article about CMM Plumbing. I was thinking of focusing on your business and what makes it stand out.\n\nWould you like to provide a sentence or two as a statement to add to the article? And would you also like me to send you a link to the published article once it goes live on northfoxdigital.com?\n\nI look forward to hearing from you.\n\nSincerely,\nNeil Fox\nNorth Fox Digital\nnorthfoxdigital.com",
  },
  {
    label: "Neil Fox article wording only, new domain and number",
    name: "Neil", email: "sender@gmail.com", phone: "5551234567",
    message: "I am working on an article about your company. Would you like to provide a sentence or two as a statement?",
  },
  {
    label: "Neil Fox number only",
    name: "Neil", email: "sender@gmail.com", phone: "978-355-7611",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Pro Bids Inc estimating pitch as sent (The Dam Plumber, 2026-12-14)",
    name: "Adam Fred", email: "info@probidsinc.com", phone: "3233520081",
    message: "Subject: Pro Bids Inc Exact B2B vendor / trade-partner inquiry from Pro Bids Inc \u2014 not a homeowner project.\nEstimators / GCs / Contractors: Keeping up with bids, takeoffs, and Xactimate estimates in-house can take a lot of time. If your team is overloaded, you're looking to outsource estimating, or you're simply missing bids because of workload, we can help with construction takeoffs, cost estimating, and Xactimate estimates. We work as an extension of your team when you need extra estimating capacity. Need help with an upcoming bid? Feel free to DM me.",
  },
  {
    label: "Pro Bids wording only, new domain and number",
    name: "Adam", email: "sender@gmail.com", phone: "5551234567",
    message: "If you're looking to outsource estimating, we can help when you need extra estimating capacity.",
  },
  {
    label: "Pro Bids number only",
    name: "Adam", email: "sender@gmail.com", phone: "(323) 352-0081",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-15 — getfamous.io AI-visibility pitch (Alpha Omega).
  {
    label: "Ken Barton getfamous.io pitch as sent (Alpha Omega, 2026-12-15)",
    name: "Ken Barton", email: "ken@getfamous.io", phone: "4079787064",
    message: "hey Alpha Omega Plumbing,\n\n47% of americans used ai to find a local business last month.\n\ni'm Ken with famous. do you know how you rank on chatgpt, claude, perplexity and gemini? let us run a free analysis for you at getfamous.io\n\n- Ken Barton, ceo and founder of famous",
  },
  {
    label: "getfamous.io mentioned, from gmail",
    name: "Ken", email: "sender@gmail.com", phone: "5551234567",
    message: "Let us run a free analysis for you at https://getfamous.io",
  },
  // Philip, 2026-12-22 — three pitches delivered after 2.82.0.
  {
    label: "Christy Mark guest-post pitch as sent (Two Brothers, 2026-12-22)",
    name: "Christy Mark", email: "christy@zoomwings.co.uk", phone: "9873788700",
    message: "Increase Organic Traffic with Targeted Guest Posts",
  },
  {
    label: "guest-post wording only, from gmail",
    name: "Christy", email: "sender@gmail.com", phone: "5551234567",
    message: "We offer targeted guest posts on high-authority sites.",
  },
  {
    label: "Virtual Estimation pitch as sent (Master Pro, 2026-12-22)",
    name: "Sarah Bennett", email: "quotes@thevirtualestimation.com", phone: "3862967048",
    message: "Hey,\nNeed help with estimates for your upcoming bids?\nWe provide detailed quantity takeoffs and cost estimates across all CSI divisions and trades, with fast turnaround so you can bid with confidence.\nPlease share your plans with us for a quick quote.\nFeel free to reach out! Email: quotes@thevirtualestimation.com\nThanks\nBest Regards\nMarketing Team,\nVirtual Estimation LLC",
  },
  {
    label: "Virtual Estimation wording only, new domain and number",
    name: "Sarah", email: "sender@gmail.com", phone: "5551234567",
    message: "We provide detailed quantity takeoffs and cost estimates across all CSI divisions.",
  },
  {
    label: "Virtual Estimation number only",
    name: "Sarah", email: "sender@gmail.com", phone: "(386) 296-7048",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Franchise Creator pitch as sent (Proverbs, 2026-12-22)",
    name: "John Romney", email: "development@franchisecreator.com", phone: "800-216-5112",
    message: "Subject: Franchising Proverbs Plumbing\n\nHello, I'm John Romney with Franchise Creator. This is a business enquiry, not a plumbing service request. Franchise Creator has worked with more than 1,300 brands over 15+ years, helping business owners explore franchising and whether it is the right next step. Would you be open to a brief conversation about franchising Proverbs Plumbing?\n\nSchedule here: https://franchisecreator.com/contact-form-bookings/",
  },
  {
    label: "Franchise Creator wording only, new domain and number",
    name: "John", email: "sender@gmail.com", phone: "5551234567",
    message: "This is a business enquiry, not a plumbing service request.",
  },
  // Philip, 2026-12-28 — delivered unflagged to CM&M.
  {
    label: "elijah tasklon pitch as sent (CM&M, 2026-12-28)",
    name: "elijah tasklon", email: "otpdavid655@gmail.com", phone: "+14378899728",
    message: "Subject: contact inquiry\n\nHi CM&M Plumbing team,\n\nI noticed your hours are Mon-Fri 8-5 and closed weekends, despite an emergency plumbers page. That mismatch can lose urgent enquiries or confuse customers when help is needed most.\n\nI help plumbing companies turn more visits into calls and booked jobs by fixing these trust and enquiry gaps. Open to a short, specific breakdown of what I would change for CM&M first? No obligation - keep the ideas either way.\n\nThanks,\nelijah tasklon\n+14378899728",
  },
  ...["I help plumbing companies get found.", "We fix trust and enquiry gaps.", "We fix trust and inquiry gaps.", "We turn more visits into calls."].map((message) => ({
    label: `elijah tasklon wording only, new sender: ${message}`,
    name: "Eli", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  {
    label: "elijah tasklon address only",
    name: "Eli", email: "otpdavid655@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "elijah tasklon number only",
    name: "Eli", email: "sender@gmail.com", phone: "(437) 889-9728",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-28 — fake project, delivered unflagged to Power Construction.
  {
    label: "Hawkins Park document lure as sent (Power Construction, 2026-12-28)",
    name: "Hawkins Park", email: "hawkinsd952@gmail.com", phone: "17137142149",
    message: "Hello,\n\nWe’re looking for a deck contractor to assess our project, recommend options, and provide an estimate. We checked your service area, and the project appears to be within the area you serve.\n\nThe address entered on this form is for correspondence. You’ll find the job site address in our project proposal document, along with site photos, approximate dimensions, a description of the work we’re considering, and notes on how we plan to use the space.\n\nPlease reply by email to request the document. We’ll send it for your review and would appreciate your estimate, along w",
  },
  ...["The address entered on this form is for correspondence.", "Please reply by email to request the document.", "You'll find the job site address in our project proposal document."].map((message) => ({
    label: `Hawkins Park wording only, new sender: ${message}`,
    name: "Hal", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  {
    label: "Hawkins Park address only",
    name: "Hal", email: "hawkinsd952@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Hawkins Park number only",
    name: "Hal", email: "sender@gmail.com", phone: "(713) 714-2149",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-28 — delivered unflagged to Proverbs.
  {
    label: "Olivia Grace estimating pitch as sent (Proverbs, 2026-12-28)",
    name: "Olivia Grace", email: "estimator.oliviagrace@gmail.com", phone: "16469304111",
    message: "Hello,\n\nWe are a team of professional estimators providing accurate quantity takeoffs, material takeoffs, labor calculations, and detailed cost estimates for residential, commercial, and industrial projects.\nWe would be happy to support your upcoming projects with our estimating services.\n\nCelebrate the New Year with savings! We're offering an exclusive 30% discount on all projects until January 1st. Best wishes for a successful year.\nWork samples are available upon request.\n\nBest regards,\nOlivia Grace\nProfessional Estimator",
  },
  ...["We are a team of professional estimators.", "We provide accurate quantity takeoffs.", "Let us support your projects with our estimating services."].map((message) => ({
    label: `Olivia Grace wording only, new sender: ${message}`,
    name: "Olive", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  {
    label: "Olivia Grace address only",
    name: "Olive", email: "estimator.oliviagrace@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Olivia Grace number only",
    name: "Olive", email: "sender@gmail.com", phone: "(646) 930-4111",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-28 — delivered unflagged to IrriGators.
  {
    label: "Pamela Rodger homepage-preview pitch as sent (IrriGators, 2026-12-28)",
    name: "Pamela Rodger", email: "pamelasrodger@gmail.com", phone: "813-557-0048",
    message: "I made a free homepage preview for you",
  },
  ...["I made a free homepage preview", "There is a homepage preview for you"].map((message) => ({
    label: `Pamela Rodger wording only, new sender: ${message}`,
    name: "Pam", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  {
    label: "Pamela Rodger address only",
    name: "Pam", email: "pamelasrodger@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Pamela Rodger number only",
    name: "Pam", email: "sender@gmail.com", phone: "(813) 557-0048",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-28 — delivered unflagged to Alpha Omega.
  {
    label: "Abdul Basit Google Ads pitch as sent (Alpha Omega, 2026-12-26)",
    name: "Abdul Basit", email: "abdulmateen02019@gmail.com", phone: "7373782866",
    message: "Hi,\n\nI'm a young google ads specialist. \n\nI need a chance to help you grow your business. \n\nDo you have few minutes to interview me please?\n\nI have experience with google ads.\n\nYou only pay me if you get results. \n\nAbdul,\n(737) 378-2866\nLocalAdsHouse.com",
  },
  ...["You only pay me if you get results.", "I need a chance to help you grow your business.", "See LocalAdsHouse for details.", "See localadshouse.com"].map((message) => ({
    label: `Abdul Basit wording only, new sender: ${message}`,
    name: "Abe", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  {
    label: "Abdul Basit address only",
    name: "Abe", email: "abdulmateen02019@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Abdul Basit number only",
    name: "Abe", email: "sender@gmail.com", phone: "(737) 378-2866",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-28 — second pitch from this sender, delivered unflagged to 7 Kings.
  {
    label: "Sebastian Grupp pitch as sent, new domain and number (7 Kings, 2026-12-28)",
    name: "Sebastian Grupp", email: "sebastian@tradebookingdesk.com", phone: "845-935-0302",
    message: "Hi Trusted Lawn Care Company in Austin TX team — Sebastian from GrowthEngine Digital (not a quote request).\n\nI'm looking for one local contractor in Austin who can handle 5–15 extra homeowner jobs in the next 8 weeks. Are you able to take that on? Just reply to this email.",
  },
  ...["Seb from GrowthEngine Digital here.", "Can you handle 5-15 extra homeowner jobs?"].map((message) => ({
    label: `Sebastian Grupp wording only, new sender: ${message}`,
    name: "Seb", email: "sender@gmail.com", phone: "5551234567", message,
  })),
  ...[
    ["name", { name: "Sebastian Grupp" }],
    ["domain", { email: "seb@tradebookingdesk.com" }],
    ["number", { phone: "(845) 935-0302" }],
  ].map(([what, over]) => ({
    label: `Sebastian Grupp ${what} only`,
    name: "Seb", email: "sender@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.", ...over,
  })),
  // Philip, 2026-12-29 — both delivered to the client (CM&M, Indiana Flow).
  {
    label: "Tucker Cody / Mark X Media pitch as sent (CM&M, 2026-12-29)",
    name: "Tucker Cody", email: "sales@markxmedia.agency", phone: "+1 307-218-5634",
    message: "Hi, I checked your Cedar Park page. You claim 24/7 emergency service across 20+ cities, yet stated hours are Monday to Friday 8 to 5, with no review count and no online booking. Emergency callers choose whoever responds first. We run a 30-Day Booked Pipeline Sprint: a conversion landing funnel, Google profile and review rebuild, and speed-to-lead automation. Worth a 15-minute call this week to walk through what we would fix first?\nTucker Cody, Mark X Media",
  },
  {
    label: "Mark X Media wording only, new sender: Tom here from MarkXMedia.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Tom here from MarkXMedia.",
  },
  {
    label: "Mark X Media wording only, new sender: We run a 30-Day Booked Pipeline Sprint.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "We run a 30-Day Booked Pipeline Sprint.",
  },
  {
    label: "Mark X Media wording only, new sender: We build a conversion landing funnel.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "We build a conversion landing funnel.",
  },
  {
    label: "Mark X Media wording only, new sender: We set up speed-to-lead automation.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "We set up speed-to-lead automation.",
  },
  {
    label: "Mark X Media domain only",
    name: "Tom", email: "tom@markxmedia.agency", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Mark X Media number only",
    name: "Tom", email: "sender@gmail.com", phone: "(307) 218-5634",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Alpha restoration document lure as sent (Indiana Flow, 2026-12-29)",
    name: "Alpha restoration llc", email: "Alpharestorationllc@outlook.com", phone: "(870) 268-9108",
    message: "Hi Indianaflow,\n\nI hope you're doing well. We'd like to get a quote for an upcoming project, and I've sent you a document setting out our requirements in detail. click here\n\nPlease review it when you have a chance and send us your quote based on the scope it describes. If anything is unclear or you need more information to price the work, just let me know and I'll be happy to help.\n\nThank you in advance, and I look forward to hearing from you.",
  },
  {
    label: "Alpha restoration wording only, new sender: I've sent you a document setting out our requirements in detail.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "I've sent you a document setting out our requirements in detail.",
  },
  {
    label: "Alpha restoration wording only, new sender: Please send us your quote based on the scope it describes.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Please send us your quote based on the scope it describes.",
  },
  {
    label: "Alpha restoration address only",
    name: "Tom", email: "alpharestorationllc@outlook.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Alpha restoration number only",
    name: "Tom", email: "sender@gmail.com", phone: "870-268-9108",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-29 — three more, delivered to the client.
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow) as sent",
    name: "Ralph Mobley", email: "boutslim58@gmail.com", phone: "313-698-7632",
    message: "Owner/manager: proposal, not a service request. Ahmad & Omar — Ralph Mobley; short, sweet, simple. An AI marketing system answers calls/messages, follows up to booking, runs texts/email/reviews. After 5, burst-pipe jobs go to 24/7 rivals using this — 2027+, get with it or get passed. About $97 a month, free trial — and right now new customers get 50% off the first 3 months, $48.50 a month, if you're in by Dec 31: https://www.gohighlevel.com/?fp_ref=ralph-3b96c8 — yes or no, want me to show you how it runs for Indiana Flow? Disclosure: partner link — I earn commission if you sign up.",
  },
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow): address only",
    name: "Tom", email: "boutslim58@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow): number only",
    name: "Tom", email: "sender@gmail.com", phone: "313-698-7632",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow), wording only: An AI marketing system answers your calls.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "An AI marketing system answers your calls.",
  },
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow), wording only: Partner link: I earn commission if you sign up.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Partner link: I earn commission if you sign up.",
  },
  {
    label: "Ralph Mobley GoHighLevel affiliate pitch (Indiana Flow), wording only: See https://www.gohighlevel.com/?fp_ref=tom-1",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "See https://www.gohighlevel.com/?fp_ref=tom-1",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction) as sent",
    name: "Ava Baker", email: "ava@districtcleanservices.com", phone: "16097408422",
    message: "I work in Trenton and help many local companies. I was hoping I could come by and offer a complimentary cleaning bid?\n\nThank you in advance for your response.\n\nAll the best,\n\nAva Baker\nBusiness Development Rep\nDistrictClean Services\nava@districtcleanservices.com\n\nRespond with stop to optout.",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction): address only",
    name: "Tom", email: "ava@districtcleanservices.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction): number only",
    name: "Tom", email: "sender@gmail.com", phone: "16097408422",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction), wording only: Can I offer a complimentary cleaning bid?",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Can I offer a complimentary cleaning bid?",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction), wording only: I'm with DistrictClean Services.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "I'm with DistrictClean Services.",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction), wording only: Respond with stop to optout.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Respond with stop to optout.",
  },
  {
    label: "Ava Baker DistrictClean pitch (Power Construction), wording only: Respond with STOP to opt-out.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Respond with STOP to opt-out.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping) as sent",
    name: "Riley Barrette", email: "riley@rbmarketing.ca", phone: "4168955820",
    message: "Hi, Riley here from rbmarketing. I'm not looking for a quote, just a quick question: do you have room for more customers in the new year?\n\nI run Facebook and Instagram ads for trades businesses. People answer a few quick questions first, so you're not chasing tire kickers, and each lead gets texted straight to your phone. One of my clients got 143 leads from a single campaign.\n\nIf you want more jobs lined up for the new year, I can walk you through how it would work in your area. Open to a quick 15-minute call in early January?\n\nRiley Barrette\n416-895-5820",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping): address only",
    name: "Tom", email: "riley@rbmarketing.ca", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping): number only",
    name: "Tom", email: "sender@gmail.com", phone: "4168955820",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping), wording only: Riley here from rbmarketing.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Riley here from rbmarketing.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping), wording only: I run Facebook and Instagram ads for trades businesses.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "I run Facebook and Instagram ads for trades businesses.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping), wording only: So you're not chasing tire kickers.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "So you're not chasing tire kickers.",
  },
  {
    label: "Riley Barrette rbmarketing pitch (Gomez Landscaping), wording only: A client got 143 leads from a single campaign.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "A client got 143 leads from a single campaign.",
  },
  // Philip, 2026-12-29 — delivered-flagged rows from the central log.
  {
    label: "Garrison Sakes bot as sent (Make It Drain, 2026-12-18)",
    name: "Garrison Sakes", email: "garrisonsakes@gmail.com", phone: "5712347044",
    message: "[object Object]",
  },
  {
    label: "[object Object] as the whole message, new sender",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: " [object Object] ",
  },
  {
    label: "Garrison Sakes address only",
    name: "Tom", email: "garrisonsakes@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Garrison Sakes number only",
    name: "Tom", email: "sender@gmail.com", phone: "571-234-7044",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Christy Mark number only",
    name: "Tom", email: "sender@gmail.com", phone: "(987) 378-8700",
    message: "Hi, quick question for the owner.",
  },
  // Philip, 2026-12-30 — delivered to the client.
  {
    label: "Danny Doan receptionist pitch (Adair) as sent",
    name: "Danny Doan", email: "pastacommerce@gmail.com", phone: "346-287-7121",
    message: "Hi Adair Plumbing team,\n\nI'm not a customer, but this is about the ones you miss.\n\nWhen someone calls about a burst pipe and nobody picks up, they just call the next plumber on Google. At ~$1,500 a job, missing one of those calls a month is ~$18,000 a year.\n\nI set up a receptionist that answers every call you miss, day or night, takes the job details and sends them to you. Call (346) 287-7121 and hear how it answers.\n\nDone for you, no contract, and free to try for a week. Want it? Just reply \"yes\".\n\nDanny\n\n(Reply \"no\" and I won't write again.)",
  },
  {
    label: "Danny Doan receptionist pitch (Adair): address only",
    name: "Tom", email: "pastacommerce@gmail.com", phone: "5551234567",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair): number only",
    name: "Tom", email: "sender@gmail.com", phone: "346-287-7121",
    message: "Hi, quick question for the owner.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair): number in the message only",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Call (346) 287-7121 and hear how it answers.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair), wording only: This is about the ones you miss.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "This is about the ones you miss.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair), wording only: I built a receptionist that answers every call.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "I built a receptionist that answers every call.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair), wording only: It answers every call you miss, day or night.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "It answers every call you miss, day or night.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair), wording only: Missing one of those calls a month is $18,000 a year.",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "Missing one of those calls a month is $18,000 a year.",
  },
  {
    label: "Danny Doan receptionist pitch (Adair), wording only: (Reply “no” and I won’t write again.)",
    name: "Tom", email: "sender@gmail.com", phone: "5551234567",
    message: "(Reply “no” and I won’t write again.)",
  },
  {
    label: "Suspicious TLD (.bid)",
    name: "Redacted Sender",
    email: "sender@example.bid",
    message: "CONSTRUCTION MANAGEMENT, INC.",
  },
];

const MUST_PASS = [
  {
    label: "customer who missed a call and spoke to the receptionist (Danny Doan wording never blocks on those)",
    name: "Danny Doan", email: "customer@gmail.com", phone: "5551234567",
    message: "I missed your call, sorry. I'm not a customer yet but we have a burst pipe and nobody picks up at the other plumber. Your receptionist said to reply yes if I want the Tuesday slot. Yes please, and call me back day or night.",
  },
  {
    label: "office receptionist asking for a plumber",
    name: "Maria Lopez", email: "customer@gmail.com", phone: "5551234567",
    message: "I'm the receptionist at a dental office and I answer every call here, so call the front desk. The restroom toilet is overflowing. No contract needed, just a one-time repair.",
  },
  {
    label: "customer reporting a site error, and a foreign object in a drain (never blocks on '[object Object]' inside a message)",
    name: "Dana Ruiz", email: "customer@gmail.com", phone: "5551234567",
    message: "Your booking page just says [object Object]. My kid flushed an object. Object is a toy car and the toilet is backed up.",
  },
  {
    label: "existing customer with a proposal (Ralph Mobley wording never blocks on 'proposal' or 'not a service request')",
    name: "Ralph Jones", email: "customer@gmail.com", phone: "5551234567",
    message: "Not a service request. I got your proposal and the 50% off coupon by text. After 5 is best to call me about the burst pipe job, yes or no on the monthly plan?",
  },
  {
    label: "cleaning company that needs a plumber (Ava Baker wording never blocks on 'cleaning' or 'bid')",
    name: "Ava Baker", email: "customer@gmail.com", phone: "5551234567",
    message: "I run a cleaning company in Trenton. Could you come by and give us a bid? Is the estimate complimentary? The mop sink in our district office won't stop leaking.",
  },
  {
    label: "customer from a Facebook ad (Riley Barrette wording never blocks on 'facebook', 'instagram' or 'tire kicker')",
    name: "Riley Barrett", email: "customer@gmail.com", phone: "5551234567",
    message: "I saw your Facebook and Instagram ads, superb marketing by the way. I'm no tire kicker: we want new sod in the new year. Open to a quick 15-minute call in early January?",
  },
  {
    label: "customer asking about hours and online booking (Mark X Media wording never blocks on those)",
    name: "Tucker Cody", email: "customer@gmail.com", phone: "5551234567",
    message: "I checked your Cedar Park page. You say 24/7 emergency service but the hours are Monday to Friday 8 to 5, and there is no online booking. Can someone give me a 15-minute call about a leaking pipeline to the house?",
  },
  {
    label: "real restoration company with a scope document (Alpha restoration wording never blocks on the name, 'document' or 'scope')",
    name: "Alpha Restoration LLC", email: "office@gmail.com", phone: "5551234567",
    message: "We'd like to get a quote for an upcoming project. I can send you a document with our requirements and the scope of work. Please review it and send us your quote. If you need more information to price the work, let me know.",
  },
  {
    label: "homeowner named Sebastian, not a quote request (Grupp wording never blocks on a first name, 'local contractor' or 'homeowner')",
    name: "Sebastian Gray", email: "customer@gmail.com", phone: "5551234567",
    message: "Not a quote request: I'm an existing homeowner customer looking for the local contractor who did extra jobs at my place 8 weeks ago. Just reply to this email.",
  },
  {
    label: "customer from a Google ad, and a job applicant (Abdul Basit wording never blocks on 'google ads', 'interview' or his name)",
    name: "Abdul Basit", email: "customer@gmail.com", phone: "5551234567",
    message: "I saw your google ads and need a water heater replaced. Also my son is a young plumber with experience, do you have a few minutes to interview him?",
  },
  {
    label: "customer mentioning the homepage and a free estimate (Pamela Rodger wording never blocks on 'homepage', 'preview' or 'free')",
    name: "Pamela Jones", email: "customer@gmail.com", phone: "5551234567",
    message: "Your homepage says free estimates. Could you preview the yard and quote new sprinklers?",
  },
  {
    label: "GC's estimator asking for a plumbing price (Olivia Grace wording never blocks on 'estimator', 'takeoffs' or 'cost estimate')",
    name: "Olivia Grace", email: "customer@gmail.com", phone: "5551234567",
    message: "I'm the estimator for a general contractor. Can you give us a detailed cost estimate for the plumbing on a residential project? I have material takeoffs and labor calculations I can share.",
  },
  {
    label: "out-of-town owner and a GC with documents (2026-12-28 wording never blocks on 'proposal', 'document', 'job site' or 'deck contractor')",
    name: "Dana Ruiz", email: "customer@gmail.com", phone: "5551234567",
    message: "We're looking for a deck contractor to give us an estimate. My mailing address is in New York but the job site address is 12 Oak St. I have a project proposal, site photos and approximate dimensions. Reply by email and I will send the document over.",
  },
  {
    label: "customer asking about weekend hours (2026-12-28 wording never blocks on hours, 'booked', 'enquiry' or 'no obligation')",
    name: "Dana Ruiz", email: "customer@gmail.com", phone: "5551234567",
    message: "I noticed your hours are Mon-Fri 8-5 and closed weekends, but you have an emergency plumbers page. Can you help this Saturday? I booked a job with another company and they never showed. This is just an enquiry, a no obligation quote is fine.",
  },
  {
    label: "franchise owner, guest bathroom and a contractor with plans (2026-12-22 wording never blocks on 'franchise', 'guest', 'takeoffs' or 'estimate')",
    name: "Dana Ruiz", email: "customer@gmail.com", phone: "5551234567",
    message: "I own a franchise restaurant and the kitchen drain is backed up. Also the guest bathroom toilet runs at my house. Separately, I'm a builder: can you send an estimate off our plans and takeoffs for a new duplex?",
  },
  {
    label: "GC asking for a plumbing bid off takeoffs, and a homeowner with an Xactimate estimate (Pro Bids wording never blocks on 'bid', 'takeoff' or 'Xactimate')",
    name: "Adam Fred", email: "customer@gmail.com", phone: "5551234567",
    message: "We're a GC bidding a 4-unit remodel. Can you send a plumbing bid off our takeoffs by Friday? Separately, my own house had a leak and the adjuster's Xactimate estimate seems low, can you come estimate the repair?",
  },
  {
    label: "customer who read an article and needs a statement ('article' and 'statement' never block alone)",
    name: "Neil Fox", email: "customer@gmail.com", phone: "5551234567",
    message: "Read your article about tankless heaters. Ours died, please come quote one. Can you also send an itemized statement for my HOA?",
  },
  {
    label: "customer who wants a report for insurance (BI-pitch wording never blocks on 'report' or 'dashboard')",
    name: "Lee Chan", email: "customer@gmail.com", phone: "5551234567",
    message: "Need a written report of the leak for my insurance. Also a light on the water heater's dashboard keeps blinking.",
  },
  {
    label: "customer who saw the client's press article (link-placement wording never blocks on 'article' or 'mentions')",
    name: "Sam Ortiz", email: "customer@gmail.com", phone: "5551234567",
    message: "Saw the article that mentions you on einpresswire about water heaters. Ours is leaking, can you come out this week?",
  },
  {
    label: "customer who runs a website business (website-pitch wording never blocks on 'build sites' or 'new customers')",
    name: "Lee Park", email: "customer@gmail.com", phone: "5551234567",
    message: "We build sites for a living and our office restroom is flooding. Are you still taking new customers? Need someone today.",
  },
  {
    label: "customer who found us on Google Maps / ChatGPT ('ranking', 'google maps', 'chatgpt' never block)",
    name: "Dana Cole", email: "customer@gmail.com", phone: "5551234567",
    message: "Found you on Google Maps and ChatGPT recommended you too. Your website says you do sprinkler repair; zone 2 is ranking last on my list of problems but the main line is leaking.",
  },
  {
    label: "property manager looking for a plumber to partner with (Calder wording never blocks on its parts)",
    name: "Morgan Bell", email: "customer@gmail.com", phone: "5551234567",
    message: "We manage 12 rentals and want one plumber to partner with this year. Not a pitch. Who's the right person to talk to about it? Our family office is on Main St and has a leak.",
  },
  {
    label: "customer on a plain .co address",
    name: "Morgan Bell", email: "morgan@bellbakery.co", phone: "5551234567",
    message: "Our kitchen drain is backing up, can you come today?",
  },
  {
    label: "customer on a team.<company>.com address",
    name: "Morgan Bell", email: "morgan@team.bellbakery.com", phone: "5551234567",
    message: "Our kitchen drain is backing up, can you come today?",
  },
  {
    label: "customer on a team.<company>.co.uk address",
    name: "Morgan Bell", email: "morgan@team.bellbakery.co.uk", phone: "5551234567",
    message: "Our rental's water heater is leaking, can you come today?",
  },
  {
    label: "customer whose company name starts with team, on .co",
    name: "Morgan Bell", email: "morgan@teambell.co", phone: "5551234567",
    message: "Our kitchen drain is backing up, can you come today?",
  },
  {
    label: "formal property-manager inquiry (northfinancials wording never blocks on its parts)",
    name: "Janna Northrup", email: "customer@gmail.com", phone: "5551234567",
    message: "Dear Sir/Madam, I am reaching out to inquire about the services your company offers for our 8 rental units. Please send service packages, pricing and any requirements for getting started. I would appreciate your response at your earliest convenience. Kind regards",
  },
  {
    label: "homeowner selling a house, with great Google reviews (2026-12-09 pitch wording never blocks on its parts)",
    name: "Adam Fricke", email: "customer@gmail.com", phone: "5551234567",
    message: "We've considered selling the house and buyers keep asking about the water heater. You have great reviews on Google. We just built a new website for our bakery too, ha. Can you come look at the digital thermostat and the leak this week?",
  },
  {
    label: "homeowner who found us on Google and ChatGPT (2026-12-14 pitch wording never blocks on its parts)",
    name: "Sam Holloway", email: "customer@gmail.com", phone: "5551234567",
    message: "I was searching Google and ChatGPT for a plumber near me and you were in the top 3 results. Are you booked this week? We have local jobs at two rental houses, and the realtor wants a portfolio of the work for the listing.",
  },
  {
    label: "customer complaining about an auto-dialer, asking about expertise",
    name: "Matthew L", email: "customer@yahoo.com", phone: "5551234567",
    message: "Not spam, I promise, I hate the auto-dialer calls too. What are your areas of expertise? We need professional services for a sprinkler system that gets water in waves. Please send contact details for the tech.",
  },
  {
    label: "restaurant owner with cash-flow and CPA worries (2026-12-10 pitch wording never blocks on its parts)",
    name: "Christine Young", email: "customer@gmail.com", phone: "5551234567",
    message: "Do you guys still do drain cleaning? Our restaurant's floor drain is backing up. Cash flow is tight this month so my CPA asked me to get a quote first. Can you look over the books' shelf area too, it gets wet?",
  },
  {
    label: "customer with a water audit (seoleads wording never blocks on its parts)",
    name: "Amanda Anderson", email: "customer@gmail.com", phone: "5551234567",
    message: "I checked your website and found your number. The water company did a leak check free of cost and I can send you an audit they wrote up. We have several issues, can you come tomorrow morning?",
  },
  {
    label: "customer calling on behalf of a tenant ('on behalf of' alone never blocks)",
    name: "Sam Ortiz", email: "customer@gmail.com", phone: "5551234567",
    message: "I'm writing on behalf of my tenant. The kitchen sink is backing up and she needs someone this week.",
  },
  {
    label: "existing customer with a billing question ('not a service request' and 'after hours' never block)",
    name: "Ana Ruiz", email: "customer@gmail.com", phone: "5551234567",
    message: "Not a service request, just a billing question about last week's invoice. What's the best way to reach you after hours?",
  },
  {
    label: "customer who just bought a domain (domain-sale wording never blocks on 'domain' or 'acquisition')",
    name: "Jo Kim", email: "customer@gmail.com", phone: "5551234567",
    message: "Our company just closed an acquisition of a new building and needs a backflow test. My email domain is new, so please call.",
  },
  {
    label: "customer who mentions reviews (review-removal wording never blocks on 'review' alone)",
    name: "Pat Moore", email: "customer@gmail.com", phone: "5551234567",
    message: "Saw all your positive reviews on Google. The last plumber got a negative review from us, so we want someone reliable for a sump pump.",
  },
  {
    label: "customer on Ridgepoint Drive (the broker's name alone never blocks)",
    name: "Dana Lee", email: "customer@gmail.com", phone: "5551234567",
    message: "We're at 412 Ridgepoint Dr. Water heater is leaking, and we're selling the house next month so need it fixed fast.",
  },
  {
    label: "name that merely contains the blocked name's letters",
    name: "Shame Wallsworth", email: "customer@gmail.com", phone: "5551234567",
    message: "Our toilet keeps running, can you come out this week?",
  },
  {
    label: "customer who only shares the blocked surname",
    name: "Tom Walls", email: "customer@gmail.com", phone: "5551234567",
    message: "Kitchen sink is backed up.",
  },
  {
    label: "customer who asks to stop texts but has a job",
    name: "Redacted Customer", email: "customer@gmail.com", phone: "5551234567",
    message: "Please stop texting my old number and call this one instead. The water heater is leaking in the garage.",
  },
  {
    label: "customer who mentions company news but asks for a job",
    name: "Redacted Customer", email: "customer@gmail.com", phone: "5551234567",
    message: "Saw your company news about the new truck. Can you send someone to look at our leaking water heater?",
  },
  {
    label: "customer who mentions a newsletter but asks for a job",
    name: "Redacted Customer", email: "customer@gmail.com", phone: "5551234567",
    message: "Saw your newsletter mailer. I'm interested in a quote for a new water heater, ours is leaking.",
  },
  {
    label: "customer surnamed Seo, and Seoul in the message",
    name: "Jin Seo", email: "customer@gmail.com", phone: "5551234567",
    message: "Just moved here from Seoul, the kitchen faucet drips nonstop. Can someone come Friday?",
  },
  {
    label: "similar request with job details is not the bot template",
    name: "Redacted Customer", email: "customer@gmail.com", phone: "5551234567",
    message: "I would like more information on a tankless water heater. Please contact me by email, I work nights.",
  },
  {
    label: "customer writing 'a href' in plain words is not markup",
    name: "Redacted Customer",
    email: "customer@gmail.com",
    phone: "5551234567",
    message: "Is there a href or link I can use to pay? Also need a quote on the gutters <soon>.",
  },
  // A look-alike domain or a number sharing digits must not trip the mention check.
  {
    label: "Real lead — look-alike domain and a different 805 number",
    name: "Dana Ruiz", email: "dana@notadsmogul.com", phone: "8058008142",
    message: "Our site is notadsmogul.com, call me back at 805-800-8142 about a slab leak.",
  },
  // ── The 2026-08-31 regression guards ──────────────────────────────
  // Seven coldOutreach phrases were blocking these exact openings. Each is how a
  // real customer actually starts a contact form, and a fake success meant they
  // vanished silently. If any of these ever fails, a phrase has been put back.
  {
    label: "Real lead — opens with I CAME ACROSS YOUR WEBSITE",
    name: "Sarah Mitchell", email: "sarah.mitchell@gmail.com", phone: "5125550134",
    message: "I came across your website while looking for a plumber in Round Rock. Our water heater is leaking, can someone come out today?",
  },
  {
    label: "Real lead — opens with I JUST VISITED YOUR WEBSITE",
    name: "Tom Bradley", email: "tbradley@outlook.com", phone: "5125550142",
    message: "I just visited your website and saw you do sewer camera work. Can you do that for our line?",
  },
  {
    label: "Real lead — opens with CAME ACROSS YOUR SITE",
    name: "Kevin Park", email: "kpark@gmail.com", phone: "5125550155",
    message: "Came across your site on Google. Suspected slab leak, our water bill doubled this month.",
  },
  {
    label: "Real lead — opens with NOTICED YOUR WEBSITE",
    name: "Dave Nguyen", email: "dnguyen@yahoo.com", phone: "7375559921",
    message: "Noticed your website says you do tankless installs. Looking for a quote to replace our 50 gallon unit.",
  },
  {
    label: "Real lead — opens with I FOUND YOU THROUGH YOUR WEBSITE",
    name: "Maria Alvarez", email: "malvarez@gmail.com", phone: "5125550163",
    message: "I found you through your website. The toilet upstairs runs constantly, can someone take a look?",
  },
  {
    label: "Real lead — opens with FOUND YOU THROUGH YOUR GOOGLE LISTING",
    name: "Angela Ruiz", email: "aruiz@hotmail.com", phone: "5125550177",
    message: "Found you through your Google listing. Do you service Georgetown? Need a water softener installed.",
  },
  {
    label: "Real lead — asks for a NO OBLIGATION quote",
    name: "Robert Diaz", email: "rdiaz@gmail.com", phone: "5125550166",
    message: "Outdoor spigot drips and the upstairs toilet runs. Could I get a no obligation quote please?",
  },
  {
    label: "Real lead — customer's first name is MAVIS",
    name: "Mavis Johnson", email: "mavisj@gmail.com", phone: "5125550188",
    message: "Kitchen sink is backing up into the dishwasher. Need someone out this week.",
  },
  {
    label: "Real job — sewer snake VIDEO for a retail project",
    name: "Customer A",
    email: "customer.a@example.com",
    phone: "5550101010",
    message:
      "Hi, We are looking for pricing for a sewer snake video for our retail project at the shopping center. We will need a copy of the video to send to the client. Thank you",
  },
  {
    label: "Real federal contract — uses SCOPE OF WORK",
    name: "Customer B",
    email: "customer.b@example.com",
    phone: "5550202020",
    message:
      "Hello, please let me know if you are capable to complete this scope of work and what will be the cost. Weekly Pumping: The Contractor shall pump and completely evacuate all wastewater from both 1,000-gallon holding tanks.",
  },
  {
    label: "Real commercial quote — hydro jetting, nonprofit",
    name: "Customer C",
    email: "customer.c@example.org",
    phone: "5550303030",
    message:
      "Reaching out on behalf of our organization, looking to receive a written quote for your plumbing services. Recommendation: Clean the sewer line with hydro jetting service, remove debris.",
  },
  {
    label: "Real lead — camera inspection with VIDEO report",
    name: "Customer D",
    email: "customer.d@example.com",
    phone: "5550404040",
    message:
      "We would like to schedule a camera inspection to check if the pipe is clogged, damaged, collapsed, or needs replacement. Provide a written report with photos or video, if possible.",
  },
  {
    label: "Real lead — warranty work, mentions BUSINESS and customer",
    name: "Customer E",
    email: "customer.e@example.com",
    phone: "5550505050",
    message:
      "This is the warranty department with our main office. We have a customer in your area that needs service work done on a water softener.",
  },
  {
    label: "Real lead — simple drain clog",
    name: "Customer F",
    email: "customer.f@example.com",
    phone: "5550606060",
    message: "Kitchen slow drain and got slower then stopped. How much cost to unclog",
  },
  {
    label: "Real lead — water heater",
    name: "Customer G",
    email: "customer.g@example.com",
    phone: "5550707070",
    message: "Hot water heater isn’t working.",
  },
  {
    label: "Real lead — commercial kitchen grease line",
    name: "Customer H",
    email: "customer.h@example.org",
    phone: "5550808080",
    message:
      "I'm reaching out from our facility requesting to attain an estimate to get the main grease lines for our commercial kitchen jetted and camera inspection.",
  },
  {
    label: "Real lead — realtor scheduling a septic pump",
    name: "Customer I",
    email: "customer.i@example.com",
    phone: "5550909090",
    message:
      "I'm helping out my client schedule a cesspool pump at her new home. She would like to schedule septic pumping for the 23rd, 24th, or 25th of this month.",
  },
  {
    label: "Real lead — water filtration quote",
    name: "Customer J",
    email: "customer.j@example.com",
    phone: "5551010101",
    message:
      "We are interested in getting a quote for a whole house carbon filter and under sink reverse osmosis system.",
  },
  {
    label: "Real lead — customer refers to an ARTICLE they read on the site",
    name: "Customer L",
    email: "customer.l@example.com",
    phone: "5552223333",
    message:
      "I read your article about when to turn the irrigation system off for winter and would like a quote to have mine serviced.",
  },
  {
    label: "Real lead — customer offers photos, uses WOULD THAT BE HELPFUL",
    name: "Customer M",
    email: "customer.m@example.com",
    phone: "5554445555",
    message:
      "There is water pooling under the kitchen sink. I can send photos of the leak before you come out, would that be helpful?",
  },
  {
    label: "Real lead — customer mentions finding the WEBSITE",
    name: "Customer K",
    email: "customer.k@example.com",
    phone: "5551111111",
    message: "I found your website on Google and need someone to look at a leaking water heater.",
  },
];

let failures = 0;

console.log("── MUST BLOCK (real spam wording) ──────────────────────");
for (const c of MUST_BLOCK) {
  const v = checkSpam(c);
  const ok = v.blocked;
  if (!ok) failures++;
  console.log(
    `${ok ? "  ✓ blocked" : "  ✗ LEAKED "}  ${c.label}${ok ? `  [${v.rule} → ${v.reason}]` : ""}`
  );
}

console.log("\n── MUST PASS (real customer wording) ───────────────────");
for (const c of MUST_PASS) {
  const v = checkSpam(c);
  const ok = !v.blocked;
  if (!ok) failures++;
  console.log(
    `${ok ? "  ✓ passed " : "  ✗ FALSE POSITIVE"}  ${c.label}${ok ? "" : `  [${v.rule} → ${v.reason}]`}`
  );
}

// ── Layer 3: origin / referer ───────────────────────────────────
// The allowlist ALWAYS keeps ".vercel.app": client sites live on their preview URL
// for the whole build-and-review period, and a rejection returns a fake success, so
// an over-tight allowlist silently discards real leads while looking like it works.
const ALLOWED = ["indianaflow.com", "localhost", ".vercel.app"];
const ORIGIN_CASES = [
  ["native form post from the contact page", { referer: "https://www.indianaflow.com/contact" }, true],
  ["fetch() POST sending Origin only", { origin: "https://www.indianaflow.com" }, true],
  ["submission from the Vercel preview URL", { origin: "https://indiana-flow.vercel.app" }, true],
  ["local development", { origin: "http://localhost:3000" }, true],
  // 2026-09-08: 66 sqlmap probes in 19 minutes, blank Origin, Referer set to the
  // endpoint itself. A browser posting a form sends the PAGE as the referer.
  ["sqlmap posting the endpoint directly", { referer: "https://www.indianaflow.com/api/contact" }, false],
  // 2026-08-14: "validate only if present" let a script skip the check entirely.
  ["script sending no headers at all", {}, false],
  ["referer from another domain", { referer: "https://evil.example/x" }, false],
  ["origin from another domain", { origin: "https://evil.example" }, false],
  // A real Origin is trustworthy on its own — a browser cannot forge it.
  ["good Origin despite an odd referer", { origin: "https://www.indianaflow.com", referer: "https://www.indianaflow.com/api/contact" }, true],
];

console.log("\n── Layer 3: origin / referer ───────────────────────────");
for (const [label, headers, shouldPass] of ORIGIN_CASES) {
  const v = checkOrigin({ origin: "", referer: "", ...headers, allowed: ALLOWED });
  const ok = v.ok === shouldPass;
  if (!ok) failures++;
  console.log(`${ok ? "  ✓ " : "  ✗ WRONG "} ${shouldPass ? "allow" : "block"}  ${label}`);
}

// ── Layer 4: content patterns ───────────────────────────────────
const CONTENT_CASES = [
  ["real customer, clean", { name: "Sarah Mitchell", phone: "(317) 555-0134", message: "Water heater is leaking, can someone come out today?" }, null],
  ["real customer quoting their own site", { name: "Dan", phone: "3175550134", message: "we run www.example.com and need a backflow test" }, "content:url"],
  ["sqlmap probe", { name: "ORDER BY 1-- -", phone: "-5244", message: "CONCAT(0x7e" }, "content:short-phone"],
  ["Cyrillic SEO spam", { name: "Мария", phone: "3175550134", message: "аудит сайта" }, "content:non-latin"],
  ["no phone at all", { name: "Bob", phone: "", message: "hello" }, "content:short-phone"],
];

console.log("\n── Layer 4: content patterns ───────────────────────────");
for (const [label, input, expected] of CONTENT_CASES) {
  const v = checkContent(input);
  const got = v.blocked ? v.layer : null;
  const ok = got === expected;
  if (!ok) failures++;
  console.log(`${ok ? "  ✓ " : "  ✗ WRONG "} ${String(got)}  ${label}`);
}

// A multilingual client must be able to turn the script rule off without losing
// the other two — the reason these are separate layers rather than one "content".
{
  const v = checkContent({ name: "Мария", phone: "3175550134", message: "аудит", nonLatin: false });
  const ok = !v.blocked;
  if (!ok) failures++;
  console.log(`${ok ? "  ✓ " : "  ✗ WRONG "} nonLatin:false lets non-Latin script through`);
}

const total = MUST_BLOCK.length + MUST_PASS.length;
console.log(
  `\n${failures === 0 ? "PASS" : "FAIL"} — ${total} keyword cases + layer 3/4 checks` +
    (failures ? ` (${failures} wrong)` : "")
);
process.exit(failures === 0 ? 0 : 1);
