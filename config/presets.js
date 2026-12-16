/**
 * CONFIG: playbook presets. This is what a client edits to change their emails and targeting.
 *
 * Each preset is a starting playbook loaded from the Outreach menu > "2. Load a playbook".
 *   blocks: [name, 'Fixed' | 'By segment' | 'AI', text or AI instruction, max words, optional A/B variant letter]
 *   segs:   [segment name, title keywords, { block name: text for this segment }]
 *   recipe: [type, what to look at, field it fills, keywords]
 *
 * RULES FOR EDITING
 *   - Every [bracketed placeholder] below MUST be replaced with your own words. The engine holds any
 *     email that still contains a [bracket], so nothing is sent with placeholder text.
 *   - Keep the block names used in `segs` identical to the names in `blocks`.
 *   - The "example" preset is a worked example with invented people and example.com addresses.
 *     Keep it as a reference or delete it (also remove its menu line in apps-script/Engine.js).
 * Loaded before the engine code by scripts/build.js.
 */
const BASE_RECIPE_ = [
  ['Website page', '/', 'Company blurb', ''],
  ['Website page', '/about', 'Company blurb', ''],
  ['Website page', '/news', 'Recent trigger', 'opened, acquired, launched, expands, hiring, award, partnership'],
  ['Website page', '/blog', 'Recent trigger', 'announce, launch, new'],
  ['Web search', '{company} news', 'Recent trigger', 'announces, opens, acquires, raises, expands'],
];

// blocks: [name, Fixed | By segment | AI, text or AI instruction, max words]
// segs:   [name, title keywords, { block name: text }]
const PRESETS_ = {
  sales: {
    name: 'Sales (B2B)', goal: '[What you want, e.g. book a 15-minute call about your service]',
    subject: '[Short subject, e.g. Quick question about {company}]',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to keep it to 10 minutes.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Signal', 'AI', 'One sentence on a specific recent fact about this contact or their company that makes this email timely.', 25],
      ['Problem', 'By segment'], ['Proof', 'By segment'],
      ['Ask', 'Fixed', '[One easy question, e.g. Worth a 15-minute call next week?]']],
    segs: [['Owner / Executive', 'owner, founder, co-founder, ceo, president, partner, principal, managing director',
        { Problem: '[The problem leaders at companies like theirs feel, in one sentence]', Proof: '[Your proof for leaders: a result, a number or a similar customer]' }],
      ['Department head', 'vp, vice president, head, director',
        { Problem: '[The problem department heads feel]', Proof: '[Your proof for department heads]' }],
      ['Manager', 'manager, lead, supervisor, coordinator',
        { Problem: '[The day-to-day problem managers feel]', Proof: '[Your proof for managers]' }]],
    recipe: BASE_RECIPE_,
  },
  job: {
    name: 'Job seeker', goal: '[e.g. get a 15-minute advice call with people on teams I want to join]',
    subject: '[e.g. Question about the team at {company}]',
    fu1: 'Hi {first}, bumping this in case it got buried. Even a couple of pointers would help a lot.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Observation', 'AI', 'One sentence on something specific this person or their team shipped, wrote, said or announced.', 25],
      ['Relevance', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Would you be open to a 15-minute chat about how your team works? I would value your advice.]']],
    segs: [['Team leader', 'head, director, vp, lead, manager, principal, partner', { Relevance: '[One line on why your background fits this kind of team]' }],
      ['Peer', 'analyst, associate, engineer, designer, specialist, consultant', { Relevance: '[One line on your background, peer to peer]' }],
      ['Recruiter', 'recruiter, talent, recruiting, sourcer', { Relevance: '[One line on the role you are targeting and why you fit]' }]],
    recipe: BASE_RECIPE_.concat([['Website page', '/careers', 'Recent trigger', 'hiring, join our team, open roles']]),
  },
  partner: {
    name: 'Partnerships', goal: '[e.g. set up a small co-marketing pilot with businesses that serve the same customers]',
    subject: '[e.g. {company} x your brand]',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to send a one-page pilot outline instead.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Overlap', 'AI', 'One sentence on the overlap between their customers and ours, using a fact about them.', 25],
      ['Joint upside', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Open to a 20-minute call to see if a small pilot makes sense?]']],
    segs: [['Owner / Founder', 'owner, founder, co-founder, ceo, president', { 'Joint upside': '[What both businesses gain, for an owner]' }],
      ['Marketing / Partnerships', 'marketing, partnerships, partner, community, brand, growth', { 'Joint upside': '[What both gain, for a marketer]' }],
      ['Operations', 'operations, ops, general manager, manager, director', { 'Joint upside': '[What both gain, for an operator]' }]],
    recipe: BASE_RECIPE_,
  },
  network: {
    name: 'Networking', goal: '[e.g. meet people in my field for coffee and build relationships]',
    subject: '[e.g. Hello from a fellow {title}]',
    fu1: 'Hi {first}, bumping this in case it got buried. No pressure at all if the timing is not right.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Common ground', 'AI', 'One sentence on genuine common ground, or something they made or said that you admire.', 25],
      ['Why you', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Would you be up for a 20-minute coffee in the next few weeks? Happy to come to you.]']],
    segs: [['Senior leader', 'vp, head, director, chief, founder, ceo, partner', { 'Why you': '[Why you want to learn from a leader like them]' }],
      ['Peer', 'manager, lead, senior, specialist, analyst, associate', { 'Why you': '[Why you want to meet a peer]' }],
      ['Community builder', 'community, events, organizer, host', { 'Why you': '[Why their community matters to you]' }]],
    recipe: [['Website page', '/', 'Company blurb', ''], ['Web search', '{first} {last} {company} podcast OR talk OR article', 'Recent trigger', 'spoke, podcast, wrote, article, panel']],
  },
  reactivate: {
    name: 'Customer reactivation', goal: '[e.g. win back past customers who have gone quiet]',
    subject: '[e.g. Catching up, {first}]',
    fu1: 'Hi {first}, bumping this in case it got buried.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Last touch', 'AI', 'One warm sentence about our last work together (from Common ground or Notes) or a recent change on their side.', 25],
      ['What\'s new', 'By segment'],
      ['Ask', 'Fixed', '[e.g. Can I send our new menu or price list, with a returning-customer discount?]']],
    segs: [['Buyer', 'manager, coordinator, buyer, purchasing, procurement, office, admin', { 'What\'s new': '[What is new that makes buying easier for them]' }],
      ['Decision maker', 'owner, director, vp, head, president', { 'What\'s new': '[What is new that matters to a decision maker]' }],
      ['Assistant', 'assistant', { 'What\'s new': '[What is new that saves an assistant time]' }]],
    recipe: BASE_RECIPE_,
  },
  example: {
    name: 'Worked example: roofing company', goal: 'Book a first call with commercial property decision-makers about roof inspections and maintenance.',
    subject: 'Roofs at {company}',
    fu1: 'Hi {first}, bumping this in case it got buried. Happy to start with one building if that is easier.',
    blocks: [['Greeting', 'Fixed', 'Hi {first},'],
      ['Signal', 'AI', 'One sentence on a specific recent fact that makes a roof conversation timely.', 25],
      ['Problem', 'By segment'], ['Proof', 'By segment'],
      ['Ask', 'Fixed', 'Would a free inspection on one of your buildings be worth 15 minutes this month?']],
    segs: [['Property Manager', 'property manager, property management, asset manager',
        { Problem: 'Most managers I talk to fight leak calls one tenant at a time each spring, and every call turns into a lease conversation nobody planned for.',
          Proof: 'We run twice-yearly inspections and send a one-page photo report per building, so you know what is coming before tenants do.' }],
      ['Facilities Lead', 'facilities, building operations, maintenance',
        { Problem: 'Most facilities teams only find out a roof is failing when a ceiling tile does, and emergency repairs cost far more than planned ones.',
          Proof: 'After every inspection we send a ranked repair list with photos, so small fixes happen before they become emergencies.' }],
      ['Owner / Investor', 'owner, principal, founder, president, partner',
        { Problem: 'On a portfolio, deferred roof work shows up later as capital spending nobody budgeted and tenants who do not renew.',
          Proof: 'We give owners a five-year roof plan per property with costs, so capital spending is planned instead of discovered.' }]],
    recipe: BASE_RECIPE_,
    contacts: [
      ['Priya', 'Natarajan', 'priya.natarajan@example.com', 'Senior Property Manager', 'Lakeview Properties', 'a manager of suburban retail plazas', '', 'added a third plaza in Mississauga', '', ''],
      ['Daniel', 'Okafor', 'daniel.okafor@example.com', 'Facilities Director', 'Harbourline Offices', '', 'leads facilities for 14 office buildings across the GTA', '', '', ''],
      ['Marie', 'Tremblay', 'marie.tremblay@example.com', 'Owner', 'Tremblay Holdings', '', '', '', '', ''],
      ['Kevin', 'Lau', 'kevin.lau@example.com', 'Asset Manager', 'Bayfront Retail Trust', '', '', '', 'we both came through the same commercial real estate mentorship program', ''],
      ['Sofia', 'Alvarez', 'sofia.alvarez@example.com', 'Building Operations Manager', 'Midtown Medical Centre', '', '', '', '', 'heard the east wing had a roof leak in October'],
      ['James', 'Whitfield', 'james.whitfield@example.com', 'President', 'Whitfield Group', '', '', '', '', ''],
    ],
  },
};
