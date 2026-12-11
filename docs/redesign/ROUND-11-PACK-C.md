# Round 11, Pack C: Opportunities, Mandates, call notes, brief and candidate scoring

Start from main after Pack B. Branch round-11c. One pull request. Do not merge; Adam approves merges.
The preview uses its own Neon branch. Never change production data by hand. Every data change in this pack is a Prisma migration (SQL inside the migration file) or code that repairs data as it is read. No one-off scripts. Each migration must be safe to run on the live database by itself on deploy, and must not delete any existing value.

Designs (build exactly; sample names and numbers are placeholders, use real data). All in docs/redesign/screens/round11/, and every decision is written up in docs/redesign/ROUND-11-LIST.md under "Approved designs, Pack C (11 Dec)":
- Opportunities: R11OppCards.png, R11OppFormRole.png, R11OppFormCompany.png, R11OppRecord.png, R11TaskForm.png, R11EmailCompose.png, R11CallReview.png, R11ConvertMandates.png
- Mandates: R11Mandates.png, R11MandatesList.png, R11MandatesListClosed.png, R11MandateForm.png, R11MandateOverview.png, R11PlaceCandidate.png
- Calls: R11CallPaste.png, R11ClientBriefReview.png, R11CandidateCallReview.png

Before you report back, check every "Done when" line on the preview yourself, one by one, and report each with what you saw. Measure alignment in the browser where an item says so and put the numbers in the report. Do not report an item as done unless you have seen it working on the preview.

## Rules that apply to everything in this pack
- No coloured states anywhere: no red, green, amber or blue meaning good, bad or late. No dots or lights on any card or row. The only new colour is the stage bar in C4.
- No "…" truncation anywhere in this pack. Text wraps inside its column or card.
- Plain English. No dashes in any visible text. Sentence case, except organisation and person type names, which are title case (Private Equity Fund, Portfolio Company, Client Contact).
- Dates use the shared ordinal helpers in src/lib/datetime.ts (Pack B, B0). No new direct date formatting.
- Nothing that is not in the designs. Do not put back anything Adam removed.
- Every screen lines up on one grid. Forms use the same grid as the organisation forms from Pack B: 920px wide, centred, 200px section title column, 40px gap, two equal field columns, 20px gaps, sections divided by a 1px #e1e6ec line with 28px above and below.
- Dark mode: every new or changed screen must look right in dark mode using the existing theme variables. No hard-coded white backgrounds or ink colours except where this brief gives a hex value; give each of those a dark mode equivalent from the existing palette.

## C1. Opportunities board (R11OppCards.png)
Files: src/app/(app)/opportunities/opportunity-board.tsx, opportunities-view.tsx, page.tsx, src/components/ui/practice-filter.tsx (stop using it here), the shared BoardCard and BoardColumn in src/components/ui/.
1. Remove the "All practices" filter from the Opportunities page.
2. Column header: stage name (13.5px, medium), then one line in 12px grey with the chance on the left ("15% likely") and the column's total fee on the right. Remove the thin progress bars under the headers.
3. Card: 14px padding (12px at the bottom), 8px corners, 1px #e1e6ec border, white. Company name first (13.5px medium), then the role underneath (12.5px, #36485c): the role title for a role opportunity, "2 roles" for a company opportunity with several roles, the single role title when it has one role, nothing when it has none. Then the client contact (12.5px grey) when there is one. Then a 1px divider, then the fee on the left and the owner's initials in a 24px grey circle on the right.
4. Every card has a minimum height of 168px with the divider and fee line pinned to the bottom. Longer content makes the card taller; it never cuts text.
5. No ⋯ menu and no dot on the card. Clicking anywhere on the card opens the opportunity. Dragging between columns still works.
Edge cases: no fee shows nothing on the left (initials stay right); no owner cannot happen (owner is required); very long company names wrap.
Done when: the board matches the design; no practices filter; no dots or ⋯ on any card; a company opportunity with two roles shows "2 roles"; cards in one column all measure at least 168px and line up at the bottom edge of their content; dragging still moves the stage.

## C2. New opportunity form: A Company or A Role (R11OppFormRole.png, R11OppFormCompany.png)
Files: src/app/(app)/opportunities/opportunity-form.tsx, new/, actions.ts, src/lib/validation for opportunities, prisma/schema.prisma.
Data (one migration):
- New enum OpportunityKind { COMPANY ROLE }. New column Opportunity.kind, default ROLE. In the same migration: set kind = COMPANY where potentialRoleTitle is null or empty, otherwise ROLE.
- New model OpportunityRole { id, opportunityId, title, employmentType, position Int, mandateId String? @unique, createdAt }. Used for company opportunities. Role opportunities keep using potentialRoleTitle and employmentType.
- Practices become multi-select: new join model OpportunityPractice { opportunityId, practiceAreaId, @@id([opportunityId, practiceAreaId]) }. The migration copies every existing practiceAreaId into it. Keep the old column for now but stop reading and writing it.
Form:
1. First section "What is it": a two-option switch, A Company / A Role. Default A Role.
2. A Role sections: The role (Client, Portfolio Company optional, Role, Employment type, Client contact, Location as country and city side by side).
3. A Company sections: The company (Company, Client contact, Location across both columns, then role rows: Role and Employment type side by side with an × to remove the row, placed just outside the right edge of the field columns; "+ Add a role" under them). Roles are optional; a company opportunity can be saved with none.
4. Both then have: Stage and value (Stage, Estimated fee with currency, Chance of winning, Expected close, Opportunity type, Source, Owner, Practice as a multi-select with removable chips), Next step (Type, Date, Note optional), Notes (one box, 110px tall).
5. Remove the auto Name field and the "More details" collapse. The opportunity's display name is worked out: role opportunity "Role at Company"; company opportunity "Company".
6. Next step Type options in this order: Research, Call, Email, Meeting, Send proposal, Follow up. Saving creates the task and sets it as the opportunity's next task, exactly as the current next step does.
7. Header: "Opportunities" small above "New opportunity", Cancel and Create opportunity on the right. Header stays pinned with a solid background when scrolling.
Edge cases: switching between A Company and A Role keeps what was typed in shared fields; a company opportunity with roles then switched to A Role keeps the first role as the role; existing opportunities open in edit with the right kind.
Done when: both forms match the designs; a company opportunity with two roles saves and shows "2 roles" on the board; practices save as several; the migration ran on the preview and every existing opportunity has a kind and its practice.

## C3. Opportunity record (R11OppRecord.png)
Files: src/app/(app)/opportunities/[id]/page.tsx, opportunity-header-actions.tsx, src/components/ui/record-timeline-card.tsx, timeline-item-menu.tsx.
1. Header: the display name from C2 as the title (26px, light), then contact, fee and chance on one line underneath ("Grace Ferreira · £38,000 · Low, 15%"). Buttons on the right: Add call notes, Mark lost, ⋯.
2. Stage bar under the header (C4).
3. Tabs: Timeline, Documents. The Audit tab is removed (C15).
4. Left column: "Next up" card (label, task title, then type, date and owner in grey, Complete button on the right). Then the timeline card: activity buttons (Call notes, Email, Meeting, Note, Task), then filters (All, Calls, Emails, Notes, Files, Changes), then items.
5. Timeline item: 32px round grey icon, then title (14px medium) with date and time on the right in grey and a ⋯ after it; body text 13.5px with 21px line height; links in Atlas blue #1d5f99 ("Full summary", "Transcript", "Open email"); then a grey meta line. 20px padding above and below each item, 1px divider between items. Everything shows in full; "Show more" appears after 20 items.
6. Right column (320px): Key facts and Client side cards, each with Edit.
Done when: the record matches the design; no Audit tab; 21 or more items show 20 then Show more; timeline text never cuts off.

## C4. Stage bar: numbered steps, powder blue (both records)
Files: src/app/(app)/opportunities/opportunity-stage-bar.tsx, src/app/(app)/mandates/stage-bar.tsx, src/components/ui/stage-progress-bar.tsx and interactive-stage-bar.tsx (make one shared component used by both records).
1. Card, 20px top padding, 18px bottom, 16px sides. One step per stage, equal widths. Each step: a 28px circle with the stage name centred 10px underneath (12.5px, 15px line height, wraps when needed).
2. Completed step: circle filled #b8d3ea with a #1d4f7d tick. Name in ink.
3. Current step: white circle, 2px #4f86b8 ring, number in #4f86b8, plus a 4px #e6eff8 halo around the ring. Name in ink, medium weight.
4. Future step: white circle, 1.5px #d5dce4 ring, number and name in #8796a8.
5. A 2px line joins the circles centre to centre, stopping at each circle's edge: #b8d3ea up to the current step, #e3e8ee after it.
6. Opportunities: steps are Signal identified, Contact identified, Contacted, Discovery arranged, Qualified, Proposal and terms. Clicking a step moves the opportunity to that stage (same action as today). "Convert to mandate →" sits on the right inside the card; it reads "Convert to mandates →" for a company opportunity with two or more roles.
7. Mandates: steps are Brief, Searching, Longlist, Shortlist, Interviews, Offer, Placed. Not clickable: the stage is worked out from the candidates, as today. When the mandate is filled, every step shows completed including Placed.
8. Dark mode: completed and current colours stay; white circles use the card colour.
Done when: both records show the bar exactly as specified; measured circle size 28px and line thickness 2px; clicking an opportunity step moves the stage; the mandate bar cannot be clicked; a filled mandate shows all seven ticked.

## C5. New task pop-up (R11TaskForm.png)
Files: src/app/(app)/tasks/task-form.tsx, edit-task-dialog.tsx, and wherever the record "Task" button opens it.
1. 560px pop-up. Type (Call, Email, Meeting, Follow up, Research) and Due side by side. Then Title across both columns, pre-filled from the type and the record ("Call Grace Ferreira", "Email Grace Ferreira", "Research Meritas Health Diagnostics") and editable. Description (optional, 88px). Owner, then "Linked to" as plain text (the record name), no blue box.
2. Footer: Cancel, Add task.
Done when: opening Task on a record pre-fills a title that changes with the type until the user edits it; saving links it to the record.

## C6. Email from a record (R11EmailCompose.png)
Files: src/app/(app)/activities/composer-actions.ts, src/lib/gmail-client.ts, the record pages' Email button.
1. 680px pop-up. Rows divided by thin lines: From (the user's connected address), To (the record's contact as a removable chip with their email; more can be added), "Cc Bcc" on the right of the To row which reveal those rows, Subject. Then the message body. Attachments listed as chips with size. Footer: "Attach file" on the left, Cancel and Send on the right. No templates, no Save draft.
2. Send goes through the user's connected Gmail, so it lands in their Sent folder. The email is logged on the record's timeline straight away as one clean item (subject as the title, first lines as the body, "Open email" link).
Edge cases: no Gmail connected: Send is replaced by "Connect Gmail" which opens Settings, Connections; contact with no email: To is empty and focused; send failure shows the reason and keeps the draft in the pop-up.
Done when: Adam can send an email from the Meritas opportunity on the preview, it appears in his Gmail Sent folder and on the timeline.

## C7. Add call notes: one pop-up, whole transcript, summary on every call (R11CallPaste.png, R11CallReview.png)
Files: src/app/(app)/call-notes/add-call-notes-dialog.tsx, review-client.tsx, [id]/page.tsx, actions.ts, apply.ts, src/lib/call-transcript-ai.ts, call-transcript-text.ts, call-summary-headings.ts.
1. Paste step (880px pop-up): "Who was on the call" (people chips), "When" (defaults to now), then "Transcript or notes": a box 440px tall that scrolls inside and takes any length of text. Under it: "Upload a file instead" on the left (.docx, .txt, .vtt, .srt, .pdf, as today) and the live word count on the right. Footer: Cancel, Read call.
2. Read call shows a calm loading state in the same pop-up, then the review in the same pop-up. No separate review page: the call-notes/[id] review page is no longer used from records (keep the batch page working).
3. Whole transcript: remove the 30,000 word cut (MAX_TRANSCRIPT_WORDS). If a transcript is longer than the model can take in one go, split it into parts on speaker turns, read each part, then combine into one summary. Nothing is ever silently dropped.
4. Every saved call gets the summary: What was discussed (2 to 4 sentences), Their situation (candidate) or Their brief (client) as bullets, Next steps as bullets. The timeline shows that summary as the item's body, with "Full summary" and "Transcript" links.
5. Repair: calls already saved with a transcript but no summary (the two Meritas calls: one shows raw transcript words, one is blank) get their summary generated automatically: when the record is opened, and in the existing hourly sweep. No manual script.
6. Which review appears depends on who was on the call and where it was added: a client call on an opportunity uses R11CallReview.png (summary, Suggested updates, Tasks); a client call on a mandate uses C8; a candidate call on a mandate uses C9; anything else uses R11CallReview.png.
7. Save returns to the record with the call at the top of the timeline.
Done when: a 45,000 word transcript pasted on the preview is read in full (its last next step appears in the summary); both Meritas calls show a proper summary on the preview without anyone running a script; review happens in the pop-up and Save lands back on the record.

## C8. Client call on a mandate: pull out the brief and the assessment criteria (R11ClientBriefReview.png)
This is the start of every search: Adam takes the brief on a call with the client, drops the transcript in, and Atlas writes the brief and the criteria candidates will be scored against.
Data (one migration):
- New enum CriterionPriority { ESSENTIAL IMPORTANT USEFUL }.
- New model MandateCriterion { id, mandateId String?, opportunityId String?, opportunityRoleId String?, title String, description String, priority CriterionPriority, position Int, createdAt, updatedAt }. Exactly one of the three links is set.
- New columns Mandate.reportsTo String?. Opportunity.briefJson String? and OpportunityRole.briefJson String? to hold a brief taken before the mandate exists.
- Migration: for every mandate with text in assessmentCriteria, create one MandateCriterion per non-empty line, priority IMPORTANT, description empty, in order. Keep the old column; stop reading and writing it.
AI (src/lib/call-transcript-ai.ts, client call on a mandate):
1. Brief fields: Role summary (2 or 3 sentences), Business context (2 or 3 sentences: what the company is, owner, size, why now), Must haves (bullets), Nice to have (bullets), Base salary (from and to, currency), Bonus and equity, Reports to, Location (city, country, office pattern). Only what was said on the call; leave a field out when it was not discussed. Never invent figures.
2. Assessment criteria: 4 to 7 criteria for what really matters to the client. Each has a title (under 12 words, written as what the candidate has done or is, "Led an exit or sale process as FD or CFO"), a priority (Essential, Important, Useful, from how strongly the client spoke about it), and a description of 2 to 4 sentences on what good looks like in the client's own terms, including the detail a later candidate call can be judged against (numbers, scale, situations, what would not be good enough). If the mandate already has criteria, return the existing ones with any improvements and add new ones; never drop one silently.
Review (pop-up, 1000px):
3. Meta line: With, date and time, mandate name. Then Call summary (What was discussed, Next steps side by side; Transcript and Edit links on the right).
4. The brief: one row per field found: tick box, label (170px column, grey), value. Rows divided by thin lines. Edit makes the values editable in place.
5. Assessment criteria: one row per criterion: tick box, title (14px medium) with the priority on the right, description underneath (13.5px, 22px line height). Edit makes title, priority and description editable; "+ Add a criterion" adds an empty one.
6. Footer: Back to transcript, Cancel, Save to mandate. Only ticked items are saved. Brief values overwrite the matching mandate fields (Role summary to roleSummary, Business context to businessContext, Must haves to requiredExperience, Nice to have to preferredExperience, salary to min and max base and currency, Bonus and equity to bonusInformation and equityInformation, Reports to to reportsTo, Location to city, countryCode and workArrangement). Criteria are saved as MandateCriterion rows.
7. On an opportunity: a client call can carry brief and criteria too. For a role opportunity they are kept in Opportunity.briefJson and MandateCriterion rows linked to the opportunity; for a company opportunity the AI assigns each item to the role it belongs to (OpportunityRole.briefJson and criteria linked to the role). On Convert to mandate (C13) they are copied into each new mandate's fields and criteria. The opportunity review screen stays as R11CallReview.png, with brief items listed under Suggested updates.
Edge cases: a call that never discusses the role (a catch-up): no brief rows and no criteria, only the summary; a second brief call refines existing criteria rather than duplicating them; very long descriptions wrap.
Done when: on the preview, Claude pastes a real client brief transcript on a mandate and the review shows a filled brief and at least four criteria with priorities and full descriptions; Save puts them on the mandate's Overview exactly as R11MandateOverview.png; a brief taken on an opportunity appears on the mandate after Convert.

## C9. Candidate call on a mandate: score against the criteria (R11CandidateCallReview.png)
Data (one migration):
- New model CandidateCriterionScore { id, candidateProcessId, criterionId, score Int (1 to 10), evidence String, sourceActivityId String?, updatedAt, @@unique([candidateProcessId, criterionId]) }.
- CandidateProcess.overallScore now runs 1 to 10. The migration doubles every existing overallScore and the six fixed scores (functional fit, PE experience, sector fit, motivation, pay fit, location fit), so old values keep their meaning. Update the validation in src/lib/validation/candidate-process.ts to 1 to 10.
- The six fixed scores are no longer shown or edited anywhere; the mandate's own criteria replace them. Keep the columns.
AI (candidate call on a mandate): the model gets the transcript, the mandate brief and every criterion with its priority and description.
1. For each criterion: a score from 1 to 10 and a paragraph of 3 to 5 sentences of evidence from the call: what the candidate said, specific facts (numbers, companies, years), how it compares to the description, and any gap. If the call did not cover a criterion, say so plainly and score it only on what is known, never invent experience.
2. Overall: a score from 1 to 10 and a paragraph of 4 to 6 sentences: overall fit, strongest points, the main gap and what to test next. Essential criteria weigh most. Atlas also works out a weighted average (Essential 3, Important 2, Useful 1) and gives it to the model as a guide; the model's overall score is what is shown.
3. The call summary as in C7 (What was discussed, Their situation, Next steps).
Review (pop-up, 1000px):
4. Meta line, then Call summary as three columns (What was discussed wider, then Their situation, then Next steps), Transcript and Edit on the right.
5. "Assessment against the brief" with Edit. Overall first, then one row per criterion in the mandate's order. Each row: title (14px medium), paragraph underneath (13.5px, 22px line height), score on the right as the number only (24px; Overall in medium weight). No "/10", no colour. Every score sits on one right edge, its top level with the title. Rows divided by thin lines, 20px above and below.
6. Edit lets Adam change any score (1 to 10) and any paragraph before saving. Footer: Back to transcript, Cancel, Save call.
7. Save stores the call on the timelines (candidate, mandate), writes each criterion score and evidence to CandidateCriterionScore (a later call replaces the earlier score; the earlier call keeps its own copy in its summary), and sets overallScore and assessmentSummary on the candidate's process.
8. Show it: the candidate's detail pop-up in the mandate (src/app/(app)/mandates/process-detail-dialog.tsx) replaces the six fixed scores with the same assessment layout: Overall, then each criterion with score and evidence, editable.
Edge cases: mandate with no criteria yet: the review shows the summary plus one line "Add assessment criteria to this mandate to score candidates" with a link to the Overview; a criterion added after the call shows "Not scored yet" in the candidate's pop-up; candidate on two mandates is scored separately against each.
Done when: on the preview Claude pastes a real candidate transcript on the Oakfield mandate and every criterion gets a score and a full paragraph, plus an overall; the numbers line up on one right edge (report the x positions); after Save the candidate's pop-up shows the same assessment; an existing 4 out of 5 now reads 8.

## C10. Mandates board and list (R11Mandates.png, R11MandatesList.png, R11MandatesListClosed.png)
Files: src/app/(app)/mandates/page.tsx, mandates-view.tsx, mandate-board.tsx, mandates-list.tsx, candidate-board.tsx.
1. Header: "Mandates" with live count, interviewing count and total fees underneath; New mandate on the right, vertically centred with the title block.
2. Under it: Board / List switch on the left; Everyone filter on the right. Remove the All practices filter and the Closed dropdown.
3. Board columns: Brief, Searching, Longlist, Shortlist, Interviews, Offer. Header: stage name, then "1 mandate" on the left and the column's total fee on the right, both 12px grey.
4. Card: same shell as C1. Role (13.5px medium), client (12.5px #36485c), candidate count ("2 candidates", grey), divider, fee on the left, owner initials on the right. Minimum height 184px, divider and fee pinned to the bottom. No next step line, no dot, no ⋯. Clicking opens the mandate.
5. List view: a Live / Closed switch appears beside Board / List. Live columns: Role and client (role, client underneath in grey), Stage, Candidates, Fee, Target date, Owner. Closed columns: Role and client, Outcome (Filled or Cancelled), Placed (candidate name), Fee, Closed (date), Owner. Hairline column dividers 0.5px #f0f2f5 as on the People list. Rows at least 60px.
6. Candidate board inside a mandate: rename the column "Client interviews" to "Interviews" everywhere it appears, and remove the dot from every candidate card.
Done when: both views match the designs; no practices filter or Closed dropdown; no dots on any board card in Atlas (search the code for the dot component and report it unused on boards); Closed shows the Head of FP&A mandate.

## C11. New mandate form (R11MandateForm.png)
Files: src/app/(app)/mandates/mandate-form.tsx, new/page.tsx, [id]/edit/page.tsx, the RolePicker component.
1. Same form grid as C2. Sections and fields exactly as the design: Client (Client, Portfolio Company, Hiring manager, HR contact); The role (Role, Practice optional, Seniority, Employment type, Work arrangement, Location as country and city); The brief (Role summary, Business context, Must haves, Nice to have, each 88px tall; Assessment criteria as separate rows, each with an × just outside the right edge, then "+ Add a criterion"); Package (Base salary from, Base salary to, each with currency; Bonus; Equity); Terms and fee (Engagement model, Fee type, Fee with a % sign inside the box, Payment terms, Terms signed); Dates (Target shortlist, Target completion); Ownership (Owner, Source, Confidentiality, Priority).
2. Remove Tags, Number of hires and the More details collapse. Everything is visible.
3. Assessment criteria rows in the form are titles only; priority defaults to Important and description can be filled from the Overview or the brief call (C8).
4. Bug fix: the Role picker shows the full role list straight away and lets you type your own, whether or not a Practice is chosen. Today it is empty until a Practice is picked (mandate-form.tsx line 186 passes no practices).
5. Source is filled automatically when the mandate comes from an opportunity and is required otherwise, as today.
Done when: the form matches the design; Role offers every role with no Practice chosen and accepts a typed role; a mandate saves with three criteria and they show on its Overview.

## C12. Mandate record and Overview tab (R11MandateOverview.png)
Files: src/app/(app)/mandates/[id]/page.tsx, mandate-header-actions.tsx, mandate-banner.tsx.
1. Breadcrumb "Mandates" only (no reference number). Title (26px, light). Underneath: client, fee ("£43,400 fee"), employment type, work arrangement, city, separated by grey dots. No stage label beside the title.
2. Buttons on the right: Add call notes, Add candidate, ⋯.
3. Stage bar (C4).
4. Tabs in this order: Overview (opens first), Candidates, Timeline, Interviews, Offer, Fees, Documents. The Brief tab is removed: its content lives on Overview. The Audit tab is removed (C15).
5. Overview left column:
   - Candidates card: title and "View all" (opens the Candidates tab). Seven equal boxes in a row with 6px gaps: Longlist, Approached, Interested, Shortlist, Interviews, Offer, Placed. Each box 76px tall, 8px corners, 1px #e1e6ec border, #f8fafc fill, number (20px) above the stage name (12px grey), both centred. All boxes look the same whatever the number. Counts use the same stage grouping as the candidate board columns.
   - The brief card with Edit: Role summary, Business context, then Must haves and Nice to have side by side as bullets. Grey labels, 13.5px text.
   - Assessment criteria card with Edit: one row per criterion: title (13.5px medium), priority on the right, description underneath in #36485c. Thin lines between rows. Edit opens the criteria for editing (title, priority, description, reorder, delete, add).
6. Right column (320px): Package and fee (Base salary, Bonus, Fee, Model, Payment terms), Key dates (Terms signed, Target shortlist, Target completion), Client side (Hiring manager, HR contact, Funds), Details (Seniority, Confidentiality, Owner). Each card has Edit. Labels column 130px so no label wraps.
Edge cases: empty brief fields are left out; no criteria shows "No assessment criteria yet" with "+ Add a criterion"; a mandate with zero candidates shows seven boxes of 0.
Done when: the page matches the design; Overview opens first; no reference number, stage label, Brief tab or Audit tab; the seven boxes measure equal widths (report them).

## C13. Convert to mandate, including several roles (R11ConvertMandates.png)
Files: src/app/(app)/opportunities/create-mandate-dialog.tsx, actions.ts, prisma/schema.prisma.
Data (one migration): remove @unique from Mandate.sourceOpportunityId so one opportunity can have several mandates; add Opportunity.mandates (list). Keep Opportunity.wonMandateId set to the first mandate created so existing reports keep working, and change reads that show "the mandate" to use the list.
1. Role opportunity: the pop-up is as today, restyled to match (Agreed fee, Lead consultant, Start date).
2. Company opportunity: title "Convert to mandates". One block per role: tick box, role title (14px medium), employment type in grey, then Agreed fee (currency and amount) and Lead consultant side by side, indented to the role title. One Start date for all at the bottom. The button reads "Create N mandates" with N the number of ticked roles; it is disabled at 0.
3. Each created mandate takes the role title, employment type, client, portfolio company, contact, practice, source and the brief and criteria for that role (C8 point 7). The opportunity moves to won and links to all of them.
Done when: converting a company opportunity with two roles on the preview creates two mandates with the right titles, fees and criteria, both linked back to the opportunity.

## C14. Drag to Placed opens Place candidate (R11PlaceCandidate.png)
Files: src/app/(app)/mandates/candidate-board.tsx, place-candidate-dialog.tsx, candidate-process-actions.ts.
1. Dropping a candidate in the Placed column opens the Place candidate pop-up instead of refusing the move. Title "Place " plus the candidate's name.
2. Fields: Accepted offer (across both columns), Placement date, Start date, Employment type, Agreed base (currency and amount), Fee (currency and amount, pre-filled from the mandate's fee terms and the agreed base), Guarantee. Footer: Cancel, Record placement.
3. Cancel puts the card back where it was. Record placement saves the placement and moves the card.
Done when: dragging a candidate to Placed on the preview opens the pop-up; Cancel returns the card; saving places them and the mandate shows Placed on its stage bar.

## C15. Remove the Audit tab everywhere
Files: src/app/(app)/opportunities/[id]/page.tsx, mandates/[id]/page.tsx, organisations/[id]/page.tsx (search for value="audit" and any other record with an Audit tab).
Remove the tab and its content from every record. Changes are still logged in the background. The Settings "Audit log" page for admins stays.
Done when: a search of src finds no record page with an Audit tab.

## C16. Gmail sync
Settings, Connections on the live site shows Gmail connected for ascott@reign.partners but "not synced yet", although the mailbox-sync cron is set to run every 5 minutes in vercel.json.
1. Find out why. Check: the cron actually running on the Vercel plan (runs in the Vercel logs), CRON_SECRET set for production, the sync throwing an error for this connection, the token scopes, and GMAIL_PUBSUB_TOPIC. Report what you found.
2. Fix it so the connection syncs and Connections shows when it last synced ("synced 3 minutes ago").
3. Emails with people and organisations in Atlas appear on their timelines as one clean line each.
Done when: on the preview (Adam signs in to Gmail there), Connections shows a recent sync and a real email from today appears on the right person's timeline. Report the cause on production so it can be fixed there on merge.
The full Emails view on records (Adam's item 81: threads, reading, replying) is designed next and comes as a follow-up to this pack.

## Report back
For every item: what you changed (files), the migration names, and each "Done when" line with what you saw on the preview. Include the alignment measurements asked for in C4, C9 and C12.
