# Round 11, Pack A: foundations and fixes

Work on a branch called round-11a. Open one pull request. Do not merge to main; Adam approves merges.
The preview uses its own Neon branch. Never change production data.
Designs for this pack: docs/redesign/screens/round11/R11Login.png and R11Sidebar.png. Build them exactly. In R11Sidebar.png, "Now" is today's sidebar, "New, with guides" shows the grid lines (10px left edge, 19px icon centre, 39px word start), and "New" is the result.

Before you report back, check every item below on the preview and confirm each "Done when" line, one by one, in your report. Do not report an item as done unless you have seen it on the preview.

## A1. Fixed headers: nothing shows above them
Problem: the fixed header in src/components/ui/form-page-header.tsx (line 28, `sticky top-0 ... -mt-2.5 ...`) does not sit flush with the top of the scrolling area, so page content shows above it while scrolling. It is used by opportunity-form.tsx, organization-form.tsx and person-form.tsx.
Change: the header sits flush with the top of the scroll area, with a solid background, and nothing shows above it. Fix it in form-page-header.tsx so every page using it is fixed. If any other page has a sticky header, fix it the same way.
Done when: on New and Edit for organisations, opportunities and people, scrolling to the bottom shows no content above the header, at 1440 x 900 and at 1280 x 800.

## A2. No dots or lights anywhere
Remove every coloured status dot:
- NextActionDot and its uses: mandates/candidate-board.tsx, mandates/mandate-board.tsx, mandates/mandates-list.tsx, opportunities/opportunities-table.tsx, opportunities/opportunity-board.tsx, components/ui/next-action-card.tsx, components/ui/next-up-card.tsx.
- The unread dot on the notification bell (shell/notification-bell.tsx, line 117). Nothing replaces it.
Do not add anything in their place.
Done when: no coloured dot appears on any board card, list row, Next up card, or the bell, in light and dark.

## A3. Sidebar spacing and alignment (design: R11Sidebar.png, "New" and "New, with guides")
Expanded sidebar only. The collapsed sidebar does not change.

Spacing (src/components/shell/sidebar.tsx):
- top padding 18px to 22px
- logo row to Ask AI: 18px to 24px
- Ask AI to the New row: 12px to 14px
- New to bell: 8px to 10px
- New row to the WORKSPACE label: 18px to 26px

Alignment. Today the icons and words do not line up: icon centres sit at 19px (Ask AI), 21px (New) and 19px (menu), and the words start at 35px, 36px and 39px. Put everything on one grid, measured from the inside edge of the sidebar's 12px padding:
- Left edge, 10px: the Atlas logo, the group labels (WORKSPACE, CRM, INSIGHTS) and every icon column. Already true for the logo, labels and menu.
- Icon column: 18px wide, starting at 10px, so every icon's centre is at 19px. Icons smaller than 18px sit centred inside an 18px box.
- Words start at 39px: 10px + 18px icon column + 11px gap.
- Every icon and its word are centred on the same horizontal line. Give the words a line height of 18px so the box heights match.
Exact changes:
- Ask AI (global-search.tsx, expanded): padding-left 9px (plus its 1px border makes 10px), icon in an 18px box, gap 11px. Text size and colours unchanged.
- New (quick-create.tsx, expanded): left aligned, padding-left 10px, Plus icon 16px centred in an 18px box, gap 11px, word line height 18px. Override the Button default `[&_svg]:size-[14px]` here only. Do not change the shared Button.
- Menu items: no change.
Done when: on the preview at 1440 x 900, measured in the browser, every sidebar icon centre (Ask AI, New, all menu items) is at 19px and every word (Ask AI, New, Overview to Reports) starts at 39px from the padding edge, all within 0.5px. Put the measurements in your report. Then compare against R11Sidebar.png "New" by eye.

## A4. Sign in: Continue with Microsoft (design: R11Login.png)
- Under "Continue with Google", add "Continue with Microsoft": same full-width button, same height and style, 12px gap, Microsoft logo.
- Show both buttons always, whether or not each provider is configured.
- If Microsoft isn't configured, clicking it returns to /login with the message "Microsoft sign-in isn't set up yet." in the existing error box. No error page.
Done when: login matches R11Login.png; Google sign-in still works; clicking Microsoft shows that message.

## A5. Leadership tab (held from Round 10)
Stonebridge Travel Group's Leadership tab still says "No people linked". The Round 10 fix only covered new saves; people saved before it are not linked.
Change: link existing people to their organisation too, with a data migration that runs on the preview now and on production when merged. Report how many people it linked and to which organisations.
Done when: on the preview, Stonebridge's Leadership tab lists the people who work there (Nadia Hassan is the contact on its VP Finance opportunity; confirm she appears if she works there), and no organisation that has people shows "No people linked".

## A6. Notifications (held from Round 10)
Build docs/redesign/screens/round9/R9Notifications-light.png and -dark.png, with two changes: no bell dot (A2), and unread rows use the sidebar background colour, var(--color-side), in light and dark, not blue.
- First line: who did what, for example "Yagmur assigned you a call" or "Yagmur assigned you a meeting".
- Second line: the task and the record, for example "Call Sam Ogilvie · Vantage Logistics CFO".
- Time on the right.
- Existing notifications show the new wording too, not only new ones.
Done when: the bell menu on the preview matches R9Notifications apart from those two changes, and no row reads "New task: ...".

## A7. Wording
- Settings, Connections: remove "Needs the Microsoft app set up first." and "Not set up yet."
- After deleting a timeline item, the toast says the item's type: "Note deleted", "Call deleted", "Email deleted", "Meeting deleted", "Task deleted". Never "Activity deleted".
Done when: neither line appears on Connections, and deleting a note on the preview shows "Note deleted".

## A8. Email service and invite links
Atlas has no email service (no RESEND_API_KEY), so invites and password resets don't send.
- Tell Adam exactly what to set up: the Resend account, the DNS records for reign.partners (they go in GoDaddy), and the environment variable name. Do not set or paste any key yourself; Adam adds it in Vercel.
- Add "Copy invite link" to the ⋯ menu on invited users in Settings, Users. It copies a fresh, working invite link.
Done when: "Copy invite link" works on the preview for an invited user, and your report lists the exact Resend and DNS steps.

## A9. Offers outstanding disagree
Overview's "Offers outstanding" shows Oakfield · Group Finance Director; Reports shows Vantage. Find which is correct, use one shared calculation for both, and say in your report which offer(s) are truly outstanding and why.
Done when: Overview and Reports show the same offer(s) on the preview.

## A10. Call summaries not generated
On production, Adam's two calls on the Meritas Health Diagnostics · Financial Controller opportunity (10 Dec, 08:17) were saved without a proper summary: one shows his raw words as the preview, the other shows nothing. Find out why and fix it, so every saved call gets the same AI summary that calls already get when it works. Read production data only; do not change it.
Done when: your report states the cause, and a new call saved on the preview with a pasted transcript shows the proper summary.

## Rules for every item
Everything lines up: on any screen you touch, icons, words and edges sit on one shared grid, checked by measuring in the browser, not by eye alone. Plain English. No dashes in any text. No explanation lines under headings. Sentence case. No coloured states. Don't put back anything Adam has removed. Leave the archive purge DRY_RUN and the demo-data script alone. Never paste secrets into code, commits or messages. Run typecheck, lint, tests and a production build before reporting.
