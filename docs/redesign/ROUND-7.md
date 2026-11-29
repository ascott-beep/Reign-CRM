# Atlas · Round 7 build brief · boards

Adam wants every board back to the earlier layout (the one before round 5), without the "Convert to mandate" drop column. Pictures are in `docs/redesign/screens/round7/` (light and dark). Same ground rules as before: match the pictures, no dashes, no descriptor text, sentence case.

Work on a new branch `round-7` from `main`. One commit. Preview, don't merge.

## What changes

These three screens replace the board layouts from R5 07, R5 09, R5 13 and R6 05. Everything else from rounds 5 and 6 stays (card ⋯ menu, convert on the record, Everyone filter, no colour key).

**01 · Opportunities board**
- All six stage columns fit on one screen at 1280px wide and up. Each column is a light panel with its own header. No sideways scroll on a normal monitor; below 1280px columns keep a 170px minimum and the board scrolls.
- Column header: stage name, "% likely" and total likely fees for that stage, and a thin bar showing the stage's chance.
- Card: role title (up to 2 lines, then …), company, client contact name, then a footer line with the fee on the left and a status dot on the right.

**02 · Mandates board**
- Same panel columns, all on one screen: Brief, Searching, Longlist, Shortlist, Interviews, Offer.
- Card: role title, client, then footer with the candidate count ("14 candidates", "1 at offer", "No candidates yet") and the status dot.
- Column header is just the stage name. Click a card to open the mandate on its Candidates tab.

**03 · Candidates board inside a mandate**
- Seven columns, all on one screen, full width of the tab: Longlist, Approached, Interested, Shortlist, Client interviews, Offer, Placed. Header shows the stage name and count.
- Card: candidate name, current role · company, then footer with their next step (short) and the status dot.
- **It must not be squashed.** Today it sits inside a white card with padding, columns have a fixed width so Offer and Placed fall off the right edge, the panels are short, and names are cut ("Katarzyna Wys…"). Fix: no box around the board; it uses the full width of the page under the tabs; columns share the width equally so all seven fit; columns run down to the bottom of the screen; names wrap to 2 lines before cutting.
- Remove the summary text on the right ("3 candidates · 1 awaiting client feedback"). Board/List switch stays on the left.
- "Not progressed or withdrawn" stays as one collapsed row under the board, full width.

## Rules for every board

- **Every card is exactly the same size: 128px tall**, whatever the content. Long titles are cut at 2 lines with …, other lines cut at 1 line with …. The footer always sits at the bottom of the card. Nothing may overflow or be clipped (fixes the clipped "1 at offer").
- **Status dot**, 8px: orange = next step overdue, green = next step today or later, grey = no next step. It has an aria-label. No colour key anywhere.
- ⋯ in the card's top right (Move to, Convert to mandate / Not progressed, Mark lost, Edit). Click the card body to open the record. Arrow cursor, not the hand. Drag still works.
- Empty columns are just the empty panel. No "None at this stage".

## When you finish

Send the preview link. Don't merge.
