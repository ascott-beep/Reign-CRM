# Round 11, Pack B: Overview, Tasks, Organisations, People

Start only after Pack A is merged. Branch round-11b from main. One pull request. Do not merge; Adam approves merges.
The preview uses its own Neon branch. Never change production data. Any data migration runs on the preview now and on production only when Adam merges.

Designs (build exactly; sample names and numbers in them are placeholders, use real data):
docs/redesign/screens/round11/
- R11Overview.png
- R11Tasks.png, R11TasksTeam.png
- R11Orgs.png, R11OrgFormFund.png, R11OrgFormPortco.png, R11OrgFormOther.png
- R11People.png, R11PeopleCandidates.png, R11PeopleContacts.png, R11PersonCandidate.png, R11PersonContact.png

Before you report back, check every "Done when" line on the preview yourself, one by one, and report each. Measure alignment in the browser where the item says so and put the numbers in your report. Do not report an item as done unless you have seen it on the preview.

## Rules that apply to everything in this pack
- No coloured states anywhere: no red, green, amber or blue to mean good, bad or late. The only colour allowed is the Overview figures in B1 and the Market signals tag.
- No "…" truncation on any screen in this pack. Text wraps inside its column.
- Plain English. No dashes in any text. Sentence case, except organisation and person type names, which are title case (B9).
- Nothing new that is not in the designs. Do not put back anything Adam has removed.
- Everything lines up on one grid per screen. Measure it.

## B0. Dates use ordinals across the whole CRM
In src/lib/datetime.ts, change every formatter to the ordinal day ("do" in date-fns): 3rd Aug, 11th Dec 2026, Fri 11th Dec, Thursday 10th December. Then replace the remaining direct date formatting in pages and components (toLocaleDateString and direct format calls) with these helpers, so every date in Atlas comes from one place. Leave machine formats (yyyy-mm-dd for inputs and exports) alone.
Done when: Overview, Tasks, an opportunity timeline, a mandate, Notifications and Settings, Recently deleted all show ordinal dates, and a search of src for toLocaleDateString finds none used for display.

## B1. Overview (R11Overview.png)
src/app/(app)/dashboard/page.tsx.
Layout at 1440 x 900: header, four cards, then two rows of two equal boxes. Each lower box spans exactly two of the four card columns, so every box edge lines up with a card edge. No page scroll at 1440 x 900 and above. The gap below the last row equals the page's top padding (28px). On taller screens the boxes stretch evenly. Below about 800px high the page may scroll.
1. Cards: Fees placed, Live mandates, Offers outstanding, Awaiting client feedback. Plain white cards, no icons, no tints. The big figure on Fees placed is green #1f6b45. The other three figures are Atlas blue #1d5f99. Labels and the line under each figure stay grey.
2. Today box: exactly 4 rows, equal height: Overdue tasks, Candidates waiting on you, Opportunities with no next step, Interviews this week. "Offers to chase" is removed. Numbers are plain ink, never red. The line under each row names at most two items then "and N more", so it always fits on one line.
3. Live mandates box: up to 4 rows. Each row: role on the first line, company underneath in grey, stage on the right. Nothing else: no next step, no candidate count, no days open, no progress dashes, no dots.
4. Your week box (replaces Likely fees, which is removed from Overview): the next 3 events in the coming 7 days for the signed-in user. Source: their connected Google Calendar (the calendar.readonly connection already exists), plus interviews and meetings logged in Atlas. Columns: day ("Today", "Fri 11th"), time (14:00), then the event title with the linked Atlas record underneath in grey when an attendee or the event matches a person, organisation or mandate. Events with no match show the title only. Clicking a row opens the linked record, or the event in Google Calendar when there is no record. "View all" opens Google Calendar's week view in a new tab. Empty: "Nothing booked this week". No calendar connected: Atlas events only.
5. Market signals box: 3 signals. Each row: the signal's tag in Atlas light blue (#e2f1ff background, ink text), the headline in full (not the summary), and the verification and date line underneath.
6. Every box header link reads "View all": Today goes to Tasks, Live mandates to Mandates, Market signals to Intelligence.
7. Inside every box, titles, rows and dividers start and end at the same inner margin (24px).
Done when: at 1440 x 900 the page has no scroll; the bottom gap measures 28px; every lower box edge lines up with a card edge (report the x positions); no text is cut off; Your week shows real events from Adam's calendar on the preview, or "Nothing booked this week"; every link opens the right page.

## B2. Tasks (R11Tasks.png, R11TasksTeam.png)
src/app/(app)/tasks/.
1. One page, no To do / Upcoming / Done tabs. Each group is its own box, in this order: Overdue, Today, This week, Later. Box title like the Overview box titles, with the count in grey beside it.
2. Today always shows, with "Nothing due today" when empty. Overdue, This week and Later show only when they have tasks. This week means tomorrow to the coming Sunday. Later is after that, plus tasks with no date at the end.
3. Rows are all the same height. Tick box, then the task title with its linked record underneath in grey (clickable, opens the record), then the date on the right. Team view adds the owner's initials in a circle at the far right. A thin divider between rows starts at the task text, not the box edge.
4. Dates: Overdue and Later show "3rd Aug"; This week shows the day, "Fri 11th Dec". Plain ink, never red.
5. Priority badges (High, Urgent) are removed. Urgent tasks sort to the top of their group.
6. Ticking a task: the tick fills, the row fades to about 45% and leaves after a moment. A toast shows "Done", "Undo" and "Add next step". No strike-through. The "What's next?" pop-up is removed. Add next step opens the task form linked to the same record.
7. Header: "Tasks" and the Mine / Team switch only. The subtitle and the "New task" button are removed. "Add a task" bar (Enter to add) under the header. The full task form stays in the sidebar New menu.
8. Under the last box: "5 suggested tasks" on the left (opens the suggestions on click) and "Show completed" on the right.
9. Tasks can be deleted. Today there is no way to delete a task anywhere in Atlas. Add a ⋯ menu on each task row (shown on hover, right of the date) with Edit and Delete, and the same Delete on task items in record timelines. Delete uses the existing delete dialog and sends the task to Recently deleted.
10. Alignment: tick boxes, the Add a task plus and the box titles share one left edge; task text and "Add a task" share another; dates, "Enter to add" and "Show completed" share the right edge.
Done when: on the preview the page matches both designs; ticking a task shows the toast and Undo brings it back; no "What's next?" pop-up appears; a task can be deleted from the Tasks page and from a timeline and appears in Recently deleted; the three alignment edges measure equal within 0.5px (report them).

## B3. Organisations list (R11Orgs.png)
src/app/(app)/organisations/page.tsx.
1. Columns: Organisation (name, type underneath) | Status | Sector | Investor | Hold | Owner. Remove the Verified column and its filter.
2. Status and Hold are neutral grey labels or plain text. Never coloured.
3. Hairline column dividers from Status onwards, header row included: 0.5px, colour #f0f2f5. Barely visible, but visible.
4. A second investor shows on the line underneath: "and Meridian Capital Partners". More than two: "and 2 more".
5. Names and sectors wrap inside their column. Nothing is cut off.
6. The header row stays pinned at the top of the table when scrolling, with a solid background.
Done when: the list matches R11Orgs.png; no Verified anywhere on the page or in Filter; no coloured label; Oakfield shows both investors.

## B4. Organisation forms (R11OrgFormFund.png, R11OrgFormPortco.png, R11OrgFormOther.png)
src/app/(app)/organisations/organization-form.tsx, and the record page where it shows the same fields.
1. One grid for all three: form 920px wide, centred. Section title column 200px, 40px gap, then two equal field columns with 20px gaps. Fields 40px high. Sections separated by a line with 28px above and below. The sticky header's breadcrumb, title and buttons line up with the form's left and right edges.
2. Type buttons: Private Equity Fund, Portfolio Company, Other Company. A thin divider between options that are not selected; hidden next to the selected one.
3. PE fund: remove Current fund, Fund size, Vintage and Sectors from the form and the record page. Keep the database columns and their data; just stop showing and editing them.
4. Regions they invest in: United Kingdom, DACH, Benelux, Rest of Europe, Outside Europe. Migration: add REST_OF_EUROPE and OUTSIDE_EUROPE, move NORDICS to REST_OF_EUROPE and MIDDLE_EAST to OUTSIDE_EUROPE, then remove NORDICS and MIDDLE_EAST. Report how many records moved.
5. Every sector field is a dropdown.
6. Other company: the company type becomes the first field inside "The organisation", labelled "Kind of company". Nothing floats above the sections.
7. Switching type never moves the shared fields.
Done when: the three forms match their designs; switching type keeps Name, Website, Headquarters and City in exactly the same place (report positions); a fund saved on the preview with Rest of Europe shows it on the record.

## B5. People lists (R11People.png, R11PeopleCandidates.png, R11PeopleContacts.png)
src/app/(app)/people/page.tsx. Same table style as B3: hairline dividers, neutral labels, nothing cut off, pinned header.
1. Tabs: All, Candidates, Client Contacts.
2. All: Name (title underneath) | Organisation | Type | Owner. Remove Status and Fit.
3. Candidates: Name | Organisation | Availability | Live processes | Owner. Availability is Actively looking, Open to offers, Not looking or Placed by us, as a grey label. Remove the type tag and Fit. Relationship status stays on the record only.
4. Client Contacts: Name | Organisation | Role in hiring | Searches ("1 live") | Owner. Remove Last contact.
5. Remove Fit from every People filter. Fit lives on each mandate process only.
Done when: each tab shows exactly these columns; Filter has no Fit or Verified; no coloured label.

## B6. Person forms (R11PersonCandidate.png, R11PersonContact.png)
src/app/(app)/people/person-form.tsx. Same grid as B4.
1. Who are they: Candidate and Client Contact only. Remove Other. Migration: people of type OTHER become client contacts. Report how many.
2. Location is one field: country and city side by side.
3. Candidate: Status is renamed Availability (same four options). Willing to work in and Languages become multi-select dropdowns showing picks as small tags. The person-level Fit rating is removed from the form and the record. Keep its data in the database.
4. Candidate CV drop keeps pre-filling PE-backed roles, exits, deals, sectors and languages for review.
5. Client contact: remove Practice. Decision role includes Referrer.
6. Fields sit two to a row; nothing is left alone on a row unless the design shows it.
Done when: both forms match their designs; a candidate saved with two languages and two countries shows them on the record; no person of type Other remains on the preview.

## B7. No coloured states anywhere in the app
Convert the Badge "tone" system (success, warning, danger, info) to one neutral grey style everywhere it is used: candidate pipeline stage, interview outcome, fee paid or overdue, offer status, Connections "Connected" and "Not connected", and every other use. Also remove coloured state icons and text, such as the green tick on "Saved" in Call notes and on completed tasks in timelines. Keep the meaning in the words ("Overdue", "Paid", "Connected"), never in colour.
Allowed colour, and nothing else: the Overview figures in B1, the Market signals tag, Atlas blue links and buttons, and red only on destructive buttons such as Delete.
Done when: a search of src for success, warning, danger and info badge tones finds none in use, and a walk through Overview, Tasks, an opportunity, a mandate with candidates, a person, Reports, Call notes and Settings shows no coloured state. List every file changed.

## Before you report
Typecheck, lint, tests and a production build. Check light and dark mode on every screen in this pack. List every migration and what it changed. Never paste secrets into code, commits or messages. Leave the archive purge DRY_RUN and the demo-data script alone.
