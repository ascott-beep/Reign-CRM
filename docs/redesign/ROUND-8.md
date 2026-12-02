# Atlas · Round 8 build brief · boards, Overview, import, CVs and call notes

Pictures are in `docs/redesign/screens/round8/`, light and dark. The same ground rules apply as before:

- Match the pictures.
- No dashes.
- No descriptor text.
- Sentence case.
- Nothing gets built that isn't in a picture. If something you need isn't drawn, ask.

Work on a new branch `round-8` from `main`. Split the work into the parts below, one commit each. Send a preview and don't merge.

Parts C, D and E need an AI key, and there isn't one yet. Build everything so it works without the key. Hide the AI parts unless `ANTHROPIC_API_KEY` (or the Vercel AI Gateway key) is set. Check for the key on the server and never send it to the browser.

## Part A · Mandate candidate board (`R8CandidateBoard`)

- It must look exactly like the Mandates board. Use the **same** column and card components as the Mandates and Opportunities boards, not a copy.
  - Column: a sunk panel with a 1px border and 10px corners. Stage name on top, with "14 candidates" under it in grey. Columns run to the bottom of the page.
  - Card: fixed at 128px. Name (wraps to 2 lines), role · company, a line, then the footer with the next step and the status dot. Put a ⋯ menu top right with Move to, Not progressed and Open profile.
- All seven columns fit at 1440px. Below 1280px each column keeps 170px and the board scrolls sideways.
- Header: remove the red "Critical" box and keep the stage tag only. The actions are "Add call notes", "Add candidate" (main button) and ⋯.
- Candidates is now the first tab and the default.

## Part B · Overview (`R8Overview`, `R8OverviewNarrow`)

- Fix the overlapping boxes. Use one CSS grid with 12 columns, 16px gaps and `align-items: stretch`. No fixed heights, no absolute positioning, no negative margins. Every box grows to fit its content.
- Layout:
  - Row 1: four number boxes.
  - Row 2: Today (span 5) and Live mandates (span 7).
  - Row 3: Likely fees and Market signals (span 6 each).
- Below 1280px: the number boxes go 2 by 2 and every other box spans 12, in the same order. The page scrolls.
- Remove these descriptor lines: "Desk overview", "Stage reached, brief to offer", "value × stage probability", "Logged by your team", "Connect feeds", and the stage labels under Live mandates.
- Live mandates: replace the slider dot with six short bars, filled up to the current stage, and put the stage name on the right.
- Lists have at most 5 rows, and long text is cut with … on one line.

## Part C · Import (`R8Import1`, `R8Import2`, `R8Import3`)

This is for the first set-up, so it has to be very easy.

- **Where:** "+ New → Import" and Settings → Import. Both open the same page.
- **Step 1, Upload:**
  - Pick People, Organisations, Opportunities or Mandates, then drop a .csv or .xlsx.
  - "Download template" gives one column per field on that type's form, with the same labels and in the same order. For .xlsx, add a second sheet "Allowed values" listing the options for every dropdown field.
  - "From Pipedrive" runs the same flow with the Pipedrive column names pre-matched.
- **Step 2, Match columns:**
  - Match automatically by name, including common synonyms: Organization → Current company, Job title → Current role, Phone → Mobile, Pipedrive names.
  - Highlight any column without a match and show "Choose a field" for it.
  - The field picker options are every form field, "Add as a tag", "Add to notes" and "Don't import".
  - Continue is disabled until every column has a choice.
  - Save the mapping against the file's header row so the same layout skips this step next time.
- **Step 3, Review:**
  - Filter chips: All, Ready, Need fixing, Already in Atlas. Open on Need fixing if there are any.
  - Fix bad cells inline: an input or picker in the row with a red border, re-checked on change.
  - Duplicates are matched by email first, then by name + company. The default is Merge, which only fills empty fields and never overwrites. The other options are Skip and Add as new. "Compare" shows both side by side.
  - Create any organisations that are missing and link them. Match owners to users by name.
  - Rows that still need fixing are skipped and offered as "Skipped rows.csv".
- **Running:**
  - Run as a background job with a progress bar. When it finishes, show the toast "245 people imported · View · Undo".
  - Store an `ImportJob` with the ids it created.
  - Undo deletes only the records that import created (not merges) for 7 days. After that the job shows "Kept".
  - Only admins and the person who ran the import can undo.
- **Recent imports** shows on the right of step 1.

## Part D · CV on a candidate (`R8CandidateCV`, `R8CVCard`, `R8CVFill`, `R8CVDrop`)

- **CV card:** the first card in the candidate's right column, on the Searches and Timeline tabs. Its states are No CV (drop zone), Uploading (with a percentage), and Uploaded (first-page thumbnail, file name, date, Preview). With the AI key on, a line "9 details found · Review" is added.
- **CV and documents tab:**
  - The CV preview sits inline: PDF via the browser viewer or pdf.js; Word rendered in the browser (docx-preview or similar), with the original kept for download.
  - Toolbar: Version picker (every upload is kept), Download, Full screen, Replace.
  - Documents list on the right with a ⋯ menu: Download, Rename, Make current CV, Delete. Below it, a drop zone.
- Dropping a file anywhere on a candidate record adds it. A CV becomes the new current version and never deletes the old one.
- **Details from CV** (AI key only):
  - One row per field the CV has a value for, showing Now and From CV.
  - New or different values are ticked. Identical values show "Same" and can't be ticked.
  - Nothing is overwritten unless it's ticked. Clicking a value lets her edit it.
  - "Update Nadia" saves the ticked rows and logs "Details updated from CV" on the Timeline.
- **Add from CVs:** open it by dropping CVs on the People page or from "+ New → Candidates from CVs".
  - Show one row per file with the name, role, email and an action:
    - New candidate
    - Add to [existing person] (matched on email or name)
    - Skip
  - "Name not found" shows a name input.
  - Without the key, take the name from the file name and still attach the CV.

## Part E · Call notes (`R8CallAdd`, `R8CallReview`, `R8CallClient`, `R8CallBatch`, `R8CallTimeline`, `R8NewMenu`)

Adding calls is what Adam's partner will do most. She'll drop in raw transcripts or a summary she has already made in Claude.

- **Add call notes pop-up:** open it from the "Add call notes" button on people, opportunities and mandates, and from "+ New → Call notes".
  - With: pre-filled with the current record. She can add more people.
  - Date.
  - Transcript or notes: a big text box for pasting. Files can also be dropped: .docx, .txt, .vtt (Teams and Zoom), .srt, .pdf, and Otter or Fireflies exports.
  - "Read call" (main button, AI only) and "Save as a note only". Without the key, show only "Save".
- **Reading:** send the transcript to Claude with a fixed prompt that returns JSON. The JSON holds:
  - a summary with three parts: What was discussed, Their situation (or Their brief for a client) and Next steps;
  - suggested field updates, limited to fields that exist on that record type;
  - tasks with owner and due date;
  - stage moves;
  - for a client call, brief fields on the opportunity or mandate.
  If the pasted text is already a summary, keep her text as the summary and only extract suggestions. Show "Reading…" on the button while it runs.
- **Review page:**
  - Summary on the left, editable, with the transcript attached (View opens it full screen).
  - Suggestions on the right, grouped: Update [record], Brief, Tasks, Stage.
  - Old values are struck through and new values are in bold.
  - Everything is ticked by default except stage moves.
  - Every suggestion can be edited.
  - The count "8 of 9 selected" sits next to Save. Nothing is saved until Save.
- **Save:**
  - Create one CALL activity with the summary and the transcript as an attachment.
  - Show it on the Timeline of every person in "With" and of the linked opportunity or mandate.
  - Apply the ticked updates, tasks and stage moves, and record each one in Audit as "from call".
  - Toast: "Call saved · 5 updates, 2 tasks · Undo".
- **Several at once:** a "Call notes" page with one row per file.
  - Each row shows the file, who the call was with (auto-matched from names and emails in the transcript, otherwise a "Who was the call with?" picker), what was found, and Review.
  - The statuses are Reading…, Review, and Saved.
  - While any rows are open, the sidebar shows "Call notes" with a count under Tasks.
- **Timeline:**
  - A call shows a summary of up to 4 lines, then tags (5 details updated, 2 tasks), Transcript and Full summary.
  - "Call notes" replaces "Call" as the first log button.
  - Add a search box at the top of the Timeline that searches entries and transcripts. Global search also covers transcripts (Postgres full-text search).
- **New menu:** titles only, no letters next to them (as in round 5). Task, Call notes, Person, Organisation, Opportunity, Mandate, then a divider, then Candidates from CVs and Import.

## Data (suggested)

- `ImportJob`: type, file name, mapping JSON, counts, `createdIds`, `undoneAt`, `createdBy`, `createdAt`.
- `ImportMapping`: header signature, entity type, mapping JSON.
- `Document`: add `kind` (CV, other), `version` and `isCurrent`. Keep every version.
- `Activity` of type CALL: `summary` JSON, `transcriptDocumentId`, `durationMin`, plus a tsvector over summary and transcript.
- Put AI calls behind one server helper with a timeout and a clear error toast. Log token usage per call.

## When you finish

Send the preview link and a short list of anything you couldn't match to the pictures. Don't merge.
