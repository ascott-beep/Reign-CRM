# Round 10

Do part 1 on production first, straight away, and report back. Do parts 2 to 5 on a branch called round-10, open a pull request and send Adam the preview link. Don't merge round-10 to main without Adam's approval. The preview uses its own Neon branch.

## 1. Users and address (production, now)

Take a Neon backup branch of production first (7 day auto-delete). Adam has approved every change in this part.

1. Atlas has exactly two users, both Admin:
   - Adam Scott: change his sign-in email from adam@reign.partners to ascott@reign.partners. Keep his password, records, ownership, history and his Gmail and Calendar connection.
   - yozkan@reign.partners: add as a new Admin and send her an invite. If the invite email can't be sent, give Adam the invite link to send her himself.
   - Remove the user Yagmur Demir (yagmur@reign.partners). Move everything she owns or is assigned to Adam. Remove no other records.
   - No other users.
2. "Continue with Google" on the login page shows "Server error, There is a problem with the server configuration". Fix it. Google sign-in must work for ascott@reign.partners and yozkan@reign.partners, and an email with no Atlas user must show the normal "not set up" message, not an error.
3. Address: atlas.reign.partners is live and NEXT_PUBLIC_APP_URL is already set to https://atlas.reign.partners on Production. Make crm.reign.partners redirect permanently to atlas.reign.partners, keeping the rest of the address. Check invite, password reset and notification emails all use atlas.reign.partners.
4. Gmail and Calendar: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and MAILBOX_TOKEN_ENCRYPTION_KEY are set on Production, and Adam's Gmail and Calendar are connected (Settings, Connections shows "ascott@reign.partners · not synced yet"). Check the mailbox sync cron runs on Vercel, then confirm emails and meetings are logged against the right people. Tell Adam whether real-time Gmail push (GMAIL_PUBSUB_TOPIC) is worth setting up and what it would take. Don't change any of these environment variables.

Report back with: the backup branch name, the two users as they now stand, whether the invite went, whether Google sign-in works, and whether Gmail has synced.

## 2. Leftovers from Round 9

5. Every ⋯ menu (records, boards, lists): the icons touch the text. Add an 8px gap.
6. Settings, Connections: remove the explanation lines "Subject and first lines show on the record…", "Only you can read them…", "Connect your own mailbox below.", "From Google", "Needs the Microsoft app set up first." and "Not set up yet.".
7. Settings, Pipeline stages: remove the line "Ends with Filled or Cancelled. Those can't be renamed."
8. Settings, My profile: remove the line "Your sign-in. Ask an admin to change it."
9. Notifications: build screens/round9/R9Notifications exactly. Each row reads like "Yagmur assigned you a call", with the record name on the line below and the time on the right. Not "New task: Meeting". Remove the filter tabs and the red dots.

## 3. Bugs found on the live site

10. Notes can't be deleted. Give every note, email, call and meeting on a timeline the same ⋯ menu the records use, with Edit and Delete. Delete opens the same delete pop-up as records (R9Delete) and the item goes to Recently deleted for 30 days.
11. Then, on production, delete the test note "hdhhdjdj" (28 Nov 2026, by Adam Scott) on Stonebridge Travel Group and Nadia Hassan. Adam has approved this.
12. Stonebridge Travel Group's Leadership tab says "No people linked", but Nadia Hassan (Chief Executive Officer) is at Stonebridge. The Leadership tab must list every person linked to the organisation. Check all organisations.
13. Overview still lists the deleted "Adam Scott" candidate under "Candidates waiting on you". Deleted records must not show anywhere outside Recently deleted.
14. People list in a narrow window (about 670px wide): names disappear and the column headings overlap ("NameOrganisationType"). When the columns don't fit, hide Fit, Live processes and Owner first, and never squash Name below 160px. Check every list page the same way.

## 4. Users page

15. Settings, Users: give each row the same ⋯ menu the records use, with Edit (name, email and role) and Remove. Use the existing edit and delete pop-ups; no new design.

## Rules

Plain English. No dashes in any text. No explanation lines under headings. Sentence case. Don't put back anything Adam has removed. Leave the archive purge DRY_RUN and the demo-data script alone. Never paste secrets into code, commits or messages.
