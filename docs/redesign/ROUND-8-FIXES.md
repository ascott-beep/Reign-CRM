# Atlas · Round 8 fixes (from Claude's test of the preview)

Work on the same `round-8` branch and the same preview. One commit per section. Don't merge.

There are two new pictures in `docs/redesign/screens/round8/`:
- `R8CandidateCVEmpty`
- `R8CallBatchEmpty`

## 1 · Saving files is broken on Vercel (most important)

Uploading a CV and saving call notes both fail on the preview. The POST to `/people/[id]` returns 500, and the toast shows "Minified React error #441". Both worked on your local machine, so the likely cause is files being written to local disk, which isn't available on Vercel.
- Store every uploaded file in Vercel Blob (or in the database). The same applies to CVs, documents, transcripts and import files. Make sure the token is set for Preview and Production.
- Test it on the Vercel preview itself, not locally:
  - upload a PDF CV and a Word CV
  - save a call note
  - drop a transcript file
  - use "Candidates from CVs"
- Error toasts must never show technical text. Use plain sentences:
  - "Couldn't upload the CV. Try again."
  - "Couldn't save the call. Try again."
  Keep the Retry button.

## 2 · Add call notes pop-up

- Date and time: use one field, as in the picture ("Today, 10:30"). The time currently shows 05:08 at 17:08, so use the 24-hour clock and London time. The time box is cut off at the right edge of the pop-up.
- Remove the placeholder text "Paste the transcript or write your notes here…". The box should be empty.
- Transcript limit: raise it from 5,000 to 30,000 words and remove the "max 5,000 words" text. Don't show a limit anywhere. If a transcript is longer, save it in full, read the first 30,000 words and show no message.

## 3 · CV and documents tab with no CV (`R8CandidateCVEmpty`)

- Today there's a narrow grey box saying "No CV uploaded yet." and a loose drop zone. Use the picture instead:
  - the CV box at full width on the left, as one big drop zone with "Drop CV here" and Upload;
  - a Documents card on the right with its own drop zone.
- Remove "PDF, Word or images, up to 25 MB each" and any other helper text.

## 4 · Call notes page with nothing added (`R8CallBatchEmpty`)

- Remove the "0 calls · 0 saved" line.
- The drop zone says "Drop transcripts here", with Choose files. Don't say "recordings".
- The header button is "Add files".

## 5 · Import

- After "Import 2 people" finishes, go back to step 1, where the new import shows under Recent imports, so it can't be imported twice. The toast is "2 people imported · View · Undo".
- Undo works (the people are removed), but the row then says "Kept". After an undo it should say "Undone". "Kept" only appears after 7 days.
- Undo from the toast didn't do anything. It only worked from Recent imports.
- Empty cells in the review table show "-". Leave them blank (no dashes anywhere).
- Grammar: "1 rows skipped" should be "1 row skipped".

## 6 · Overview (match `R8Overview`)

- Subtitle: "Wednesday 2 December" only. Remove "Overview ·".
- Remove the "4 open opportunities" line under Likely fees.
- Today link: rename "Open work queue" to "Tasks", with the › arrow. Add the › arrow to "All mandates" too.
- Today rows: remove "Oldest:" and "first round still to schedule". Show only the task or record names.
- Market signals: "Verified · 4 Aug". Remove the urgency word (Immediate, High, Medium).

## Checked and fine

- New menu: titles only, no letters, and in the right order.
- Candidate board inside a mandate: same panels as the Mandates board, cards 128px, Critical box gone.
- Overview: no overlapping boxes at 1440px or 1180px.
- Import: the match and review steps work, including inline fixes and "Already in Atlas".
- Add call notes without an AI key: only Save shows.

## When you finish

Send the preview link. Don't merge.
