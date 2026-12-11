# Round 11 list (collecting, not sent)

## Held from Round 10 review
1. Stonebridge Leadership tab still "No people linked" (existing records too).
2. Notifications wording still "New task: Meeting" (match R9Notifications, fix existing).
3. Connections: remove "Needs the Microsoft app set up first." and "Not set up yet."
4. Delete toast says "Activity deleted": use the item type.
5. No email service (RESEND_API_KEY); add "Copy invite link" for invited users.

## Adam's review
6. Login page: add "Continue with Microsoft" under "Continue with Google", live from the start even though Microsoft isn't connected yet. Needs a design first.

## Overview page (agreed 10 Dec, design to follow)
7. Live mandates: remove the stage dashes. Each row: role and client · candidates | Next step (next task + due date) | Days open ("Day 23") | Stage. No colour, no red, no dots or lights anywhere, including "No next step".
8. Live mandates and Today: 4 rows each, equal height. Remove "Offers to chase" from Today (duplicates the Offers outstanding card).
9. Market signals: max 3, each clamped to 2 lines with "…", "View all" top right going to Intelligence (replaces the "1 new" badge).
10. Box header links all read "View all" (Today, Live mandates, Market signals).
11. No page scroll at 1440 x 900 and above. Bottom gap equals the top gap. On taller screens boxes stretch evenly to fill. Scroll only below about 800px high.
12. Sidebar: slightly more space between logo, Ask AI, New and bell, and before the Workspace label. No other change.
13. Every link and button on Overview checked working on the preview.


## Approved designs, Pack B (10 Dec)
Overview: screens/round11/R11Overview.png. Final decisions, replacing items 7 to 11 where they differ:
- Four top cards as now. Figures: Fees placed in green #1f6b45, the other three in Atlas blue #1d5f99. Plain white cards, no icons, no tints.
- Two equal columns below, edges lined up with the cards: Today | Live mandates, then Your week | Market signals.
- Today: 4 rows, Offers to chase removed, nothing red. Lists name at most two items then "and N more".
- Live mandates: 4 rows. Role with company underneath on the left, stage on the right. Nothing else.
- Your week replaces Likely fees: next 3 events in the coming 7 days from Google Calendar plus Atlas interviews and meetings. Columns: day (Today, Fri 11th), time, event with linked record underneath. View all opens Google Calendar. Empty: "Nothing booked this week".
- Market signals: 3, headline in full, tag in Atlas light blue #e2f1ff.
- No text is ever cut off with "…" on Overview: text wraps inside its column.
- No scroll at 1440 x 900; bottom gap equals top gap.
Tasks: screens/round11/R11Tasks.png and R11TasksTeam.png. A separate box per group (Overdue, Today, This week, Later). Today always shows, with "Nothing due today" when empty; the others show only when they have tasks. This week dates show the day (Fri 11th Dec).
Organisations: screens/round11/R11Orgs.png, R11OrgFormFund.png, R11OrgFormPortco.png, R11OrgFormOther.png.
- List: columns Organisation | Status | Sector | Investor | Hold | Owner. Verified removed. Status and hold are neutral grey, never coloured. Hairline column dividers (0.5px #f0f2f5, barely visible) from Status onwards, header included. A second investor shows underneath as "and Meridian Capital Partners". Nothing is cut off with "…".
- Organisation types in title case everywhere: Private Equity Fund, Portfolio Company, Other Company, PE Funds tab.
- Type buttons: thin divider between options, hidden next to the selected one.
- Forms: one grid for all three (section title column 200px, two equal field columns, same heights and spacing). Header contents line up with the form edges. Other company type becomes the first field, "Kind of company".
People: screens/round11/R11People.png, R11PeopleCandidates.png, R11PeopleContacts.png, R11PersonCandidate.png, R11PersonContact.png.
- Lists use the same table style as Organisations (hairline dividers, neutral labels, nothing cut off). Tabs: All, Candidates, Client Contacts.
- All: Name | Organisation | Type | Owner. Candidates: Name | Organisation | Availability | Live processes | Owner. Client Contacts: Name | Organisation | Role in hiring | Searches | Owner.
- Forms on the organisation form grid. Type buttons: Candidate, Client Contact (title case, divider). Location is one field: country and city side by side. Candidate Status renamed Availability. Willing to work in and Languages are multi-select with tags.

## Approved designs, Pack C (11 Dec)
Opportunity board cards: screens/round11/R11OppCards.png. Company on top, then the role (or "2 roles", or nothing), then the contact, then a line with the fee and the owner's initials at the bottom. All text wraps in full, no "…". Cards share one minimum height (168px) with the fee pinned to the bottom. No ⋯ menu; clicking opens the opportunity. Column headers show stage name, then chance and total; the thin progress bars under column headers are removed.

New opportunity form: screens/round11/R11OppFormRole.png and R11OppFormCompany.png. Opens with "What is it": A Company / A Role. A Role: sections Client, Portfolio Company, Role, Employment type, Client contact, Location (country and city). A Company: Company, Client contact, Location across both columns, then role rows (Role and Employment type, with × to remove beside the row) and "+ Add a role"; roles are optional. Both then have Stage and value (Stage, Estimated fee, Chance, Expected close, Opportunity type, Source, Owner, Practice multi-select), Next step (Type, Date, Note) and one Notes box at the end. Same form grid as the organisation forms: 200px title column, 40px gap, two equal field columns, 920px wide, centred.

Opportunity record: screens/round11/R11OppRecord.png. Title is the role at the company (or the company), with contact, fee and chance underneath. Buttons: Add call notes, Mark lost, ⋯. Stage bar below (see next entry). Tabs Timeline, Documents. "Next up" card with Complete. Activity buttons (Call notes, Email, Meeting, Note, Task) and filters (All, Calls, Emails, Notes, Files, Changes). Timeline items: 32px round icon, title with date and time on the right, body text, links in Atlas blue #1d5f99 ("Full summary", "Transcript", "Open email"), then a grey meta line. "Show more" at the bottom. Right column: Key facts and Client side cards, each with Edit.

Stage bar (opportunities and mandates): numbered steps on a line, powder blue (approved 11 Dec). One step per stage, equal widths, step name centred under each circle. Circles 28px. Completed: filled #b8d3ea with a #1d4f7d tick. Current: white fill, 2px #4f86b8 ring, #4f86b8 number, 4px #e6eff8 halo, name in medium weight. Future: white fill, 1.5px #d5dce4 ring, #8796a8 number and name. Connecting line 2px: #b8d3ea up to the current step, #e3e8ee after it. On opportunities, clicking a step moves the opportunity to that stage, and Convert to mandate sits on the right (Convert to mandates when there are several roles). On mandates the bar cannot be clicked: the stage is worked out from the candidates. Mandate steps: Brief, Searching, Longlist, Shortlist, Interviews, Offer, Placed.

Add call notes pop-up: screens/round11/R11CallReview.png. 920px pop-up. After pasting or uploading, the review shows the summary on the left (What was discussed, Their brief, Next steps, Transcript link) and on the right Suggested updates and Tasks, each with a tick to accept. Footer: Back to transcript, Cancel, Save call. Save returns to the record with the call at the top of the timeline.

New task pop-up: screens/round11/R11TaskForm.png. Type and Due, then an editable suggested Title (for example a Call type on this record gives "Call Grace Ferreira"), Description, Owner, and "Linked to" as plain text.

Email pop-up: screens/round11/R11EmailCompose.png. From, To (as chips), Cc and Bcc, Subject, body, attachments, Attach file. Footer: Cancel and Send. No templates and no Save draft.

Audit tab: removed from every record (Adam, 11 Dec: noise). Changes are still logged in the background; nobody sees a tab for it.

Mandates board: screens/round11/R11Mandates.png. Header "Mandates" with live count, interviewing count and fees, New mandate on the right. Board/List switch and Everyone filter. No practices filter, no Closed dropdown. Columns Brief, Searching, Longlist, Shortlist, Interviews, Offer; header shows stage name, then number of mandates and total fee. Card: role, client, candidate count, divider, fee and owner initials at the bottom. All text wraps in full. Cards share one minimum height (184px). No dots, no ⋯ menu; clicking opens the mandate.

Mandates list: screens/round11/R11MandatesList.png and R11MandatesListClosed.png. Live/Closed switch beside Board/List. Live columns: Role and client, Stage, Candidates, Fee, Target date, Owner. Closed columns: Role and client, Outcome, Placed, Fee, Closed, Owner. Filled mandates also appear in Reports, Won and lost.

New mandate form: screens/round11/R11MandateForm.png. Same form grid as the other forms. Sections: Client (Client, Portfolio Company, Hiring manager, HR contact), The role (Role, Practice optional, Seniority, Employment type, Work arrangement, Location), The brief (Role summary, Business context, Must haves, Nice to have, Assessment criteria as separate lines with + Add a criterion), Package (Base salary from and to, Bonus, Equity), Terms and fee (Engagement model, Fee type, Fee, Payment terms, Terms signed), Dates (Target shortlist, Target completion), Ownership (Owner, Source, Confidentiality, Priority). No Tags, no Number of hires, no More details. Role box offers the full role list or typing your own, without choosing a Practice first.

Mandate record: screens/round11/R11MandateOverview.png. Breadcrumb "Mandates" only, no reference number. Title, then client, fee, employment type, work arrangement and city. No stage label beside the title. Buttons Add call notes, Add candidate, ⋯. Stage bar. Tabs: Overview (first), Candidates, Timeline, Interviews, Offer, Fees, Documents. The Brief tab is folded into Overview. Overview: Candidates card with one box per candidate stage (Longlist, Approached, Interested, Shortlist, Interviews, Offer, Placed), each box 1px border, #f8fafc fill, number then stage name, all the same style. Then The brief card, then Assessment criteria card (title, priority on the right, description underneath). Right column: Package and fee, Key dates, Client side, Details.

Convert to mandates: screens/round11/R11ConvertMandates.png. A company opportunity with several roles converts into one mandate per ticked role, each with its own agreed fee and lead consultant, plus one start date. Button reads "Create 2 mandates" (the number of ticked roles).

Place candidate: screens/round11/R11PlaceCandidate.png. Dragging a candidate to Placed opens this pop-up instead of refusing. Fields: Accepted offer, Placement date, Start date, Employment type, Agreed base, Fee, Guarantee.

Add call notes, paste step: screens/round11/R11CallPaste.png. Who was on the call, When, a large Transcript or notes box, "Upload a file instead", word count. Button Read call. The whole transcript is always read, however long.

Client call review, brief and criteria: screens/round11/R11ClientBriefReview.png. After a client call on a mandate (or on an opportunity, carried over when it converts), AI pulls out the call summary, every brief field (Role summary, Business context, Must haves, Nice to have, Base salary, Bonus and equity, Reports to, Location) and the assessment criteria. Each criterion: a short title, a priority (Essential, Important or Useful) and a paragraph on what good looks like in the client's own terms. Every line has a tick; Edit on each section; + Add a criterion. Save to mandate writes the ticked items into the brief.

Candidate call review, scoring: screens/round11/R11CandidateCallReview.png. After a candidate call on a mandate, AI writes the call summary (What was discussed, Their situation, Next steps, across the top), then the assessment: Overall first, then one row per assessment criterion. Each row has the criterion title, a full paragraph of evidence from the call, and a score out of 10 shown as the number alone, right aligned on one edge. Overall score in medium weight. Essential criteria count most in the overall score. Edit before saving; Save call stores it on the candidate in that mandate.

## Tasks page (agreed 10 Dec, full redesign by Claude, design to follow)
14. One list, no tabs. Groups: Overdue, Today, This week, Later. Empty groups hidden. Done behind a "Show completed" link at the bottom.
15. Ticking: row ticks and fades out after a moment. Toast "Done" with Undo and "Add next step". No strike-through. No "What's next?" pop-up.
16. No colour: Overdue is a normal heading, dates plain. Remove High and Urgent badges; urgent sorts to the top of its group.
17. One way to add: keep the "Add a task" bar (Enter to add). Remove the "New task" button. Full form stays in the sidebar New menu.
18. Rows equal height: tick box | task, with linked record underneath (clickable) | due date right. Team view adds owner initials far right.
19. Suggestions: one line at the bottom, "5 suggested tasks", opens on click.
20. Keep Mine / Team. Remove the subtitle "4 overdue for you · nothing due today".
21. Design finish: every heading, count, row and date on one consistent grid. Fix the misaligned "Today 0 / This week 0" lines.

## Organisations (agreed 10 Dec, design to follow)
22. List: remove the Verified column and its filter.
23. Fixed page headers sit flush at the top with a solid background; nothing shows above them when scrolling. Check every page with a fixed header.
24. All sector fields are dropdowns (Portfolio and Other already are).
25. PE fund form: remove Current fund, Fund size, Vintage and Sectors. Keep Strategy, Assets under management, Smallest and Largest equity cheque, Regions.
26. Regions they invest in: United Kingdom, DACH, Benelux, Rest of Europe, Outside Europe. Nordics and Middle East come off as separate options (they fall under Rest of Europe and Outside Europe). Existing Nordics and Middle East values move to those.
27. All three new organisation forms on one grid: same label positions, field widths, section spacing and section order.

## People (agreed 10 Dec, Claude redesigns, design to follow)
28. All tab columns: Name, Organisation, Type, Owner. Remove Status and Fit.
29. Candidates tab columns: Name, Organisation, Availability (Actively looking, Open to offers, Not looking, Placed by us), Live processes, Owner. Remove the Candidate type tag and Fit. Relationship status stays on the record only.
30. Remove the person-level Fit rating from lists and filters. Fit lives on each mandate process.
31. Client contacts tab: keep columns up to Rolling hiring, Searches as "2 live", Owner. Remove Last contact.
32. New candidate form: Willing to work in and Languages become multi-select dropdowns. CV drop keeps pre-filling PE-backed roles, exits, deals, sectors and languages for review.
33. New client contact form: remove Practice (Role at the firm covers it).
34. Remove the "Other" option from Who are they. Referrers are client contacts with Decision role Referrer. Existing "Other" people become client contacts.
35. Later (not Round 11): CSV import template for Adam's partner, with exact columns.

## Opportunities (agreed 10 Dec, Claude redesigns)
36. Remove the "All practices" board filter. Practice on an opportunity is optional, multi-select, addable later.
37. Form starts with "What is it: A company / A role". Company: title is the company name, roles optional and multiple. Role: title is role at company. Board cards: company on top, then role / "2 roles" / nothing.
38. Board cards redesigned: more padding, title max 2 lines, proper divider spacing, fee and owner initials at bottom, remove grey dot, equal height.
39. New opportunity form: remove auto Name field; Next step is a type dropdown + date + optional note (replaces Notes on next step); remove "More details" collapse; Opportunity type and Source as dropdowns in main sections; Employment type in the role; Notes one visible field at the end.
40. Header bleed fix applies here too (item 23).
41. Stage bar: numbered steps on a line in powder blue (approved 11 Dec, see Pack C designs). Keep Convert to mandate.
42. Add call notes: no separate page. Paste or upload, review in the same pop-up, Save returns to the record with the call at the top.
43. Call notes summary: on every saved call, AI generates the summary (What was discussed 2 to 4 sentences, Their situation or Their brief bullets, Next steps bullets). The timeline shows that summary as the preview. "Full summary" and "Transcript" open the rest. Code must find why Adam's two calls on Meritas got no summary (one shows raw words, one blank) and fix it.
44. New task form: Title replaced by Type dropdown (Call, Email, Meeting, Follow up, Research) with an editable suggested title. Description stays. "Linked to" plain text, no blue box.
45. Timeline: more space between title, date and text; shows everything, "Show more" after 20.
46. Email compose window from the record: To prefilled, Subject, Message, Send via the user's Gmail, logged on the timeline. Claude designs it.
47. Reports: Won and lost view (each lost opportunity with reason, date, value; most common reasons).
48. Next step options, in this order: Research, Call, Email, Meeting, Send proposal, Follow up. (Applies to item 39.)
49. Delete the test task "gsgshhs" on the live Meritas opportunity (approved by Adam).

## Mandates (agreed 10 Dec, Claude redesigns)
50. Remove all coloured dots (next action status) from every board card, everywhere. No lights anywhere in Atlas.
51. Mandate board card: role, client, fee value, candidate count. No next step line. Title max 2 lines, equal height, proper spacing.
52. Remove ⋯ menus from mandate and opportunity board cards. Click opens the record.
53. Mandates board: remove All practices. Remove the Closed dropdown; List view gets a Live / Closed switch. Filled mandates also show in Reports, Won and lost.
54. New mandate form: centred, everything visible, no More details. Remove Tags and Number of hires (one mandate = one hire; several roles = several mandates). Keep Source (auto from opportunity) and Confidentiality.
55. Bug: Role picker empty until a Practice is chosen. Full role list always available, plus type your own.
56. Add Assessment criteria to the brief (schema field exists, not in form).
57. One opportunity of type "A company" can convert into several mandates, one per role.
58. Inside a mandate: new Overview tab, opens first (objectives, requirements, assessment criteria, package and fee, key dates, client contacts, one-line stage counts). Candidates second. Remove the reference number from the breadcrumb (keep "Mandates" link). Remove the stage label beside the title.
59. Dragging a candidate to Placed opens the Place candidate pop-up instead of refusing.
60. Add call notes on a candidate in a mandate: AI compares transcript to brief and assessment criteria, writes call summary, a score plus one line of evidence per criterion, and an overall assessment, for review before saving into the candidate's assessment.

## Design standard for every Round 11 screen (Adam, 10 Dec)
- Claude designs every changed screen before Code builds. Adam approves first.
- Good spacing throughout: nothing cramped, consistent gaps between boxes, rows and text.
- One grid per screen: labels, headings, counts, fields and dates line up.
- Icons and words line up across every row (sidebar grid: 10px left edge, icon centre 19px, words at 39px). Checked by measuring in the browser, not by eye alone.
- Same type sizes and components as the rest of Atlas.
- Dates everywhere use ordinals: 3rd Aug, 11th Dec, Fri 11th Dec, Thursday 10th December. One shared date formatter, used across the whole CRM.
- No lights, dots or coloured states. No explainer lines. No dashes. Sentence case.
- Nothing scrolls above a fixed header.
- Every button and link checked working on the preview.

## Intelligence (agreed 10 Dec, Claude redesigns; detailed spec to write before build)
61. Page layout: header with Log signal only (Signal log button goes; run history moves into Automations). Left: signals with To review / Accepted / Dismissed and a filter by automation. Right, top-aligned with the list: Automations, Research a company, Watching.
62. Signal card redesign, same card on every tab: type and date; one-line headline; 2-line summary with Read more; linked company and people; one plain suggestion line (no blue box); Create opportunity / Accept / Dismiss well spaced.
63. Bug: Dismissed tab scrolls sideways because text doesn't wrap. Fix by using the same card.
64. Automations: name, market, signal kinds, sources (editable defaults), time and timezone, daily cap, on/off, run history with cost. First automation: Netherlands PE market, daily 08:00 Amsterdam, all kinds. The existing watch list sweep becomes one automation.
65. Signal kinds: Deals (buyouts, bolt-ons, sale processes, exits, refinancing, fund closes); Hiring (all functions at PE funds and portfolio companies, Manager level and just below upwards, plus anything junior the AI judges a strong opportunity; includes other recruiters' ads for PE-backed clients); People moves (leadership in and out); Business change (carve-outs, restructuring, new markets, rapid growth, funding rounds).
66. Sources, belt and braces: web search (Google-style), public LinkedIn pages and job posts found through search, job boards, recruiter sites, PE and deal news (Consultancy.nl, MT/Sprout, Dutch IT Channel, public Unquote), NVP members and figures, fund portfolio and vacancy pages, press releases. No direct LinkedIn scraping (against LinkedIn's terms). Paywalled sources only if Adam has subscriptions.
67. Every signal structured as: The opportunity / The evidence (source links and dates, "Confirmed by 2 sources" or "Single source") / Why it matters for Reign / The action and approach (who first, how, when) / The hook (opening line) / Contacts (named people with role and public source, linked to Atlas or Add to Atlas; no guessed emails or numbers) / Strength (Strong, Worth watching, Background, as text) / Already in Atlas.
68. Precision rules: every fact must carry a source link and date; nothing older than 7 days; companies and people checked against Atlas; duplicates dropped; anything that fails checks is dropped, not shown. Dismiss reasons feed later runs. Each run produces a short run report (searched, found, dropped and why, cost).
69. Threshold (Adam, 10 Dec): not super strict. Show a signal when the AI is at least 50 to 60% sure it's a good opportunity. Still needs a source link and date. Replaces the "drop anything that fails checks" strictness in item 68 for relevance; facts must still be sourced.
70. LinkedIn: use public LinkedIn posts and any public job pages that web search returns. Coverage of LinkedIn job pages through search is patchy, so also search the same roles on recruiter sites, job boards and company career pages.
71. Fund context on every signal involving a PE fund: fund name, assets under management, latest fund size and close year, strategy, typical deal size, sectors, Netherlands/UK/DACH presence, with source links. Offer to update the fund's Atlas record (AUM etc.) from it.
72. Later phase (after the market automation proves itself): "Hidden candidates" sourcing per mandate. Uses the mandate brief and assessment criteria to search beyond LinkedIn: former CFOs/FDs of portfolio companies at exit, appointment press releases, conference speakers and panels, award shortlists, articles and podcasts, association boards, public company filings (e.g. UK Companies House directors). Each person comes with the evidence and why they fit. GDPR: candidates found this way must be told within a month (Atlas consent flow).

## Reports (agreed 10 Dec, full visual redesign by Claude)
73. Rebuild Reports as four sections on one page: Money, New business, Delivery, Activity. Period: this month / quarter / year / custom; Everyone or one person; Export stays.
74. Money: fees placed in the period; "Owed to you" (one figure, from mandate Fees tabs); forecast next 90 days (offers out plus weighted pipeline); fees by month bar chart. No last-year comparison. No top clients.
75. New business: won, lost, win rate, average fee, average time from first contact to signed mandate; Won and lost list with reason, date, value (item 47). No source breakdown.
76. Delivery: table of live mandates (days open, days to shortlist, candidates per stage, target date); averages for time to shortlist, time to fill, offer acceptance; placements inside guarantee.
77. Activity: calls, meetings and emails per week per person, against the previous period.
78. Remove: Data quality, candidate funnel percentages, opportunity pipeline lines, By owner numbers, "System event" as an activity type.
79. Bug: Offers outstanding disagrees between Overview (Oakfield, Group Finance Director) and Reports (Vantage, Chief Financial Officer). Find the correct source and make both match.
80. Visual: must feel like a real reporting page. Strong number tiles, one well-made chart, clean tables, generous spacing, no colour coding. Claude designs to the Round 11 standard.

## Email (Adam, 10 Dec, Claude designs)
81. Gmail inside Atlas, designed properly: on every person, organisation, opportunity and mandate, an Emails view showing threads in and out (newest first), open a thread to read it in full, reply in the thread, compose new (item 46), attachments listed, each email logged on the timeline as a clean summary line. Sync must be confirmed working first (Connections showed "not synced yet").

## Delivery plan (agreed approach)
- Four build packs, one at a time, each its own branch, PR and preview:
  A. Foundations and fixes: global header fix, no dots anywhere, spacing standard, Round 10 held fixes (1 to 5), email service, sidebar spacing, Microsoft button, test data clean-up.
  B. Overview, Tasks, Organisations, People.
  C. Opportunities, Mandates, call notes and summaries, candidate evaluation, Gmail on records.
  D. Intelligence automations, Reports.
- Per pack: Claude designs every screen, Adam approves, Claude writes the brief with a done-check per item, Code builds and self-checks, Claude checks every item on the preview, then Adam reviews, then merge.
- While Code builds one pack, Claude designs the next.

## Approved designs, Pack C (11 Dec)
Judgement calls made while building Pack C, where the brief left the exact shape to Code. Flagging each so Adam can say if any should go differently.

- **New mandate button placement.** Opportunities keeps "New opportunity" in the toolbar row (Board/List toggle, Closed, Everyone); the Mandates design (R11Mandates.png) puts "New mandate" top right next to the H1 instead. Built as a deliberate difference between the two pages, not made consistent, since that's what the two screenshots actually show.
- **Mandate Overview's candidate counts** use the same 7-way grouping as the Candidates board (Longlist/Approached/Interested/Shortlist/Interviews/Offer/Placed), not the Mandates board's own 6-way column grouping (which has no Placed column, since a placed mandate leaves the board). These are genuinely different groupings already in the codebase; Overview uses the candidate-level one.
- **New task pop-up drops Priority** entirely from view, matching the design, which shows none. The Edit task dialog (no separate screen for it) was brought in line with the same layout and also lost its visible Priority field; an existing task's priority is carried through unseen via a hidden field so a resave never silently resets it to Normal. Type stays full width options in Edit (nine types, so editing an older Interview/Admin/Other task still works) but only the five named types (Call, Email, Meeting, Follow up, Research) in New, per the brief.
- **New task title templates**: "Call {name}" / "Email {name}" / "Meeting {name}" / "Follow up with {name}" / "Research {name}", reusing wording already established elsewhere in Atlas (the activity composer's own subject defaults, and the Tasks page's "Follow up with X" next-step prompt) rather than inventing new phrasing. Call/Email/Meeting/Follow up use the record's main contact name; Research uses the organisation's name.
- **Email pop-up's "Open email" link** uses a Gmail search deep link (`mail.google.com/.../#search/rfc822msgid:...`), which opens correctly for anything sent through a connected Gmail account. An email sent through a connected Microsoft account would get the same link and it would not resolve in Gmail; nothing in the brief asked for a provider-specific link, and this pack's examples are all Gmail, so this is left as a known gap rather than building a second link format with no screen to check it against.
- **Call notes AI reads a transcript in parts of up to 60,000 words**, split only at a speaker-turn boundary (never mid-sentence), each part read separately, then combined by one final model call that is explicitly told to keep every next step from every part. A transcript at or under that length is still read in a single call.
- **Call summary repair** runs two ways, both already-existing mechanisms rather than a new one: inline whenever a record's own timeline is loaded (fixes that record's broken calls only, so the fix lands the moment someone opens it), and inside the existing hourly sweep cron (a workspace-wide net, capped per run, for anything nobody has opened yet). No new cron, no script.
- **Which review a call opens** (generic / client brief / candidate scoring) is decided by one small function from two things: which kind of record the call was added on, and whether the people on the call include a candidate. Built as a single named seam specifically so each later item (C8, C9) only had to add its own review body, not touch the pop-up's own state machine.
- **A company opportunity's brief and criteria** are assigned to whichever role the AI judges them to belong to (Opportunity.briefJson / MandateCriterion rows stay generic on a role opportunity, move to OpportunityRole.briefJson / role-linked criteria on a company one). A second brief call on the same mandate or role refines the existing criteria in place rather than adding a second, near-duplicate set.
- **Candidate scoring's weighted average** (Essential 3, Important 2, Useful 1) is only ever shown to the model as a guide figure; the number actually saved and displayed is the model's own overall score and paragraph, not the arithmetic average, per the brief's own wording.
- **A later candidate call replaces the earlier score** for a criterion it covers again (one row per candidate per criterion, kept up to date); the earlier call's own saved summary is untouched, so the history of what was said on each individual call is never rewritten.
- **Mandate.reportsTo found no home on the Overview tab** in the original C12 build (it didn't exist as a field yet). Added it to the Client side card, next to Hiring manager and HR contact, once C8 started writing to it — the closest existing grouping for "who this report is to" among the cards C12 already built.
- **Gmail sync (C16)** could only be diagnosed from the code in this environment, not from the live Vercel project (no access to its logs, env vars or cron history from here). The mailbox-sync cron code itself already documents the likely cause: it's scheduled every 5 minutes in vercel.json, but Vercel's free/Hobby plan only guarantees once-daily cron, which matches Connections showing "not synced yet" with no error recorded against the connection (an error would show a reason instead). Reported as a finding to check against the actual Vercel project and plan, not fixed from here.
