# Atlas · Round 9 · full QA fixes

Claude checked every page of the live site (read only) and tested every main function on the round 8 preview. This brief lists everything found. New pictures are in `docs/redesign/screens/round9/`, light and dark.

The ground rules haven't changed:
- Match the pictures.
- No dashes.
- No descriptor text.
- Sentence case.
- Nothing gets built that isn't in a picture. If something needs a design, ask.

Work on a new branch `round-9` from `main`, one commit per section. Test on the Vercel preview, not just locally. Send the preview link and don't merge.

## 1 · One set of stage names everywhere (most important)

There are currently three sets of names for the same stages:
- the board labels;
- the stored values that Ask AI, Audit, Reports and Ask AI chips see (Sourced, Submitted, First Interview, Final Interview, Client Review; Search Active, Interviewing, Shortlisting, Longlisting);
- the round 8 boards.

Ask AI said nobody was at "client interviews" because it only sees the old names. It also called Katarzyna "Contacted" while the board shows "Client interviews".

- Candidates on a mandate: Longlist, Approached, Interested, Shortlist, Client interviews, Offer, Placed, plus Not progressed.
- Mandates: Brief, Searching, Longlist, Shortlist, Interviews, Offer, Filled, Cancelled.
- Opportunities: Signal identified, Contact identified, Contacted, Discovery arranged, Qualified, Proposal and terms, Won, Lost.

Migrate the stored values to these names, or map them in one place, so that boards, records, Audit, Reports, Ask AI, Overview and notifications all use exactly these words.

## 2 · Rules (dashes, descriptor text, capitals)

- **Dashes:**
  - Opportunity titles use a long dash in the record header, the Convert pop-up and Recently deleted. Use "Company · Role".
  - "Medium - 50%" in the Chance dropdown.
  - The stale-threshold labels in Settings.
  - Ask AI answers use dashes. Tell the model never to use dashes.
- **Descriptor text to remove:**
  - Page subtitles: Organisations, People, Intelligence, Settings (every page), and the Audit tab ("Every edit, stage move…").
  - The Intelligence "Research a company" sentence.
  - Reports card subtitles: "Share of the 14 candidates…", "Open opportunities by owner and source", "Workspace-wide".
  - The Add to mandate pop-up: "Pick a live search…", "Approached = you have already been in touch."
  - The Convert pop-up: "Estimate £38,000" and "Moves to the new mandate…".
  - The person record: "Nothing logged yet, use "Log activity" above…" (that button doesn't exist).
  - Empty tabs: "Schedule one from a candidate's row…", "Offer details show here…", "Drop a file above…", "PDF, Word or images, up to 25 MB each".
  - Ask AI: "AI answer · from your Atlas data" and "AI can make mistakes…".
- **Capitals:**
  - Reports "BY OWNER" and "BY SOURCE".
  - Title case: "Base Salary" (Brief and Fees), "LinkedIn Message" (activity type), "Practice Area" and "Functional Specialism" (Lists and tags).
  - Audit log says "Organization". Use "Organisation".
  - Recently deleted shows types in lower case ("mandate"). Use "Mandate".
- **Placeholders:**
  - List search boxes say "Search", not "Filter by name, title or company" (organisations don't have titles).
  - Remove "Why they fit this role" and "Duration (min)".

## 3 · Bugs

1. **Currency is mixed.** Board cards show £38,000 while the column totals and page subtitle show €. Use one currency setting (see section 4, Settings), shown with its symbol only, with no "in EUR" text. Adam will choose GBP.
2. **Opportunity column totals don't update** after dragging a card to another stage (Contact identified kept the old 5% total).
3. **Convert pop-up opened from the card ⋯ menu:** clicking inside the pop-up opens the opportunity behind it (the click passes through to the card). Also, the fee isn't pre-filled there, although it is when opened from the record.
4. **New person form:**
   - The record header doesn't show "at [company]" when there's no title.
   - Field errors stay red after you type.
   - The company search shows "Add as a new organisation" before results load, which invites duplicates. Show results first, or a short loading line.
   - Check required fields in the browser before sending, so the error is instant.
5. **Duplicate warning matches the record against itself.** "Qa Candidate may be the same person" shows on Qa Candidate's own edit page.
6. **Client contact record:** "Role at the firm" says Add, while the People list shows "Decision Maker" for the same person.
7. **Tasks vs Overview don't agree.** Overview says 4 overdue (everyone) while Tasks says 0 overdue (mine). Make both open on the same view, and make the subtitle say whose ("0 overdue for you").
8. **Quick-add task:** "QA call Sam Ogilvie tomorrow" wasn't linked to Sam Ogilvie, so link a person or company named in the text. A task due tomorrow vanishes from To do, so add a "This week" group under Today.
9. **Times show in 12-hour format** ("05:57 am") in the task next-step pop-up and the opportunity composer. Use 24-hour everywhere.
10. **Add to mandate:** no confirmation toast, nothing on the person's Timeline, and the next step says "Decide whether to longlist" when they're already on the Longlist.
11. **After Convert to mandate:** no toast, and the agreed fee doesn't show in the new mandate's header.
12. **Sidebar count:** Opportunities shows 5 while the page says 4 open. Counts must match open records.
13. **Search:** results take about 2 seconds. Aim for under 0.5 seconds (prefix index, debounce of 150ms).
14. **Dragging cards on boards** (Opportunities, Mandates, candidates inside a mandate): a card can be dragged through the columns and off the edge of the screen. Keep the dragged card inside the board area; scroll the board automatically when the card nears its edge; a card dropped outside a column goes back where it came from; the page itself must never scroll sideways or grow wider while dragging.
15. **Mandate Fees tab** isn't built to the R4 Mandate fees picture. Build it: total fee, invoiced, paid and outstanding boxes, and the instalments table with Record payment and Mark invoiced. Leave out the "invoices are raised in your accounts system" line.

## 4 · Design changes (new pictures)

- **R9OppRecord, opportunity record:**
  - Matches the R6 design, with Key facts and Client side on the right.
  - "Add call notes" goes in the header.
  - Next up shows open tasks.
  - One Timeline card holds the log buttons, filter chips and history.
  - Remove the big inline composer (Activity / Note / Email / File tabs, meeting fields, "Already happened" tick). Each log button opens its own small pop-up.
- **R9MandateTimeline:**
  - The same Timeline component on the mandate.
  - Key facts and Reign team on the right.
  - The fee goes in the header.
  - Remove the ticks next to the Candidates and Brief tabs.
  - Organisations and client contacts use this same Timeline. On organisations, "Log activity" becomes "Add call notes", and an empty Leadership card shows "Add person".
- **R9ClientContacts:**
  - People list columns change with the tab. Client contacts show Role in hiring, Searches and Last contact (not Fit or Live processes).
  - Columns sort when you click a heading. The default sort is Last contact.
- **R9Delete:** a short delete pop-up, without the "what happens to everything linked" table.
- **R9SettingsGeneral:**
  - Settings save as you go, with no Save buttons, and "Saved" shows next to the card title.
  - One currency setting.
  - No descriptor lines on any settings page.
  - Remove things that don't work yet: Export everything, Grok "Coming soon", the photo upload line.
  - Pipeline stages: remove the drag handles and pencils that do nothing, and the developer note at the bottom.
  - Call it "Ask AI" everywhere, not "Ask Atlas".
- **R9AskAnswer:**
  - Answers are rendered properly, with no raw `**` or `- `.
  - A 1 to 2 sentence answer comes first, then matching records as clickable rows.
- **R9Notifications:** each notification says who did what, and on which record. Not "New task: Meeting".
- **R9Documents:**
  - An empty Documents tab is one drop zone.
  - Empty Interviews shows "No interviews" and a "Schedule interview" button. Empty Offer shows "No offer yet".

## 5 · Data on the live site (for Adam, not code)

- Test records to delete: organisations "gudegiudg", "gsgsgs", "Butterfields" and "Reign"; "Adam Scott" listed as a candidate; the duplicate "Laura Bennet"; and the note "hdhhdjdj" on Stonebridge Travel Group and Nadia Hassan.
- Demo data (Yagmur Demir, Vantage, Bracken and so on) is still live. The removal script is ready; run it only when Adam says so.

## When you finish

Send the preview link and a list of anything you couldn't match. Don't merge.
