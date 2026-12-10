# Round 10

Work on a branch called round-10. Open a pull request. Don't merge to main without Adam's approval. The preview uses its own Neon branch.

## 1. Leftovers from Round 9

1. Record ⋯ menu (Edit, Ask AI, Record consent, Download data, Delete): the icons touch the text. Add an 8px gap. Do the same in every ⋯ menu on boards and lists.
2. Settings, Connections: remove the two explanation lines ("Subject and first lines show on the record…" and "Only you can read them…").
3. Settings, Pipeline stages: remove the line "Ends with Filled or Cancelled. Those can't be renamed."
4. Notifications: build screens/round9/R9Notifications exactly. Each row reads like "Yagmur assigned you a call", with the record name on the line below and the time on the right. Not "New task: Meeting". Remove the filter tabs and the red dots.

## 2. Bugs found on the live site

5. Notes can't be deleted. Give every note, email, call and meeting on a timeline the same ⋯ menu the records use, with Edit and Delete. Delete opens the same delete pop-up as records (R9Delete) and the item goes to Recently deleted for 30 days.
6. Then delete the test note "hdhhdjdj" (28 Nov 2026, by Adam Scott) on Stonebridge Travel Group and on Nadia Hassan. Adam has approved this.
7. Stonebridge Travel Group's Leadership tab says "No people linked", but Nadia Hassan (Chief Executive Officer) is at Stonebridge. Check every organisation: the Leadership tab must list the people linked to it.
8. People list in a narrow window (about 670px wide): the Name and Organisation columns collapse, names disappear and the column headings overlap ("NameOrganisationType"). Below the width where every column fits, hide Fit, Live processes and Owner first, and never squash Name below 160px.

## 3. Users

9a. Atlas has two users and only two: Adam Scott and Yagmur Demir. Change their sign-in emails on production: adam@reign.partners becomes ascott@reign.partners, and yagmur@reign.partners becomes yozkan@reign.partners. Both stay Admin. Keep their records, ownership and history. Take a Neon backup first. Adam has approved this.
9b. Settings, Users: let an admin change a user's name and email (a ⋯ menu on each row with Edit). Settings, My profile: remove the line "Your sign-in. Ask an admin to change it."
9c. Overview still lists the deleted "Adam Scott" candidate under "Candidates waiting on you". Deleted records must not show anywhere outside Recently deleted.

## 3b. New address: atlas.reign.partners

9. atlas.reign.partners is added to the Vercel project and pointed at GoDaddy. Set NEXT_PUBLIC_APP_URL to https://atlas.reign.partners for Production. Make crm.reign.partners send people to atlas.reign.partners (permanent redirect, keep the rest of the address). Check emails, invite links and password reset links all use the new address.

## 4. Gmail and Google Calendar

10. The code for Gmail and Google Calendar is already there (Settings, Connections, Gmail). It needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, which Adam is adding in Vercel. Once they're in:
    - check Connect on Settings, Connections, Gmail goes to Google and back to Atlas, using https://atlas.reign.partners/api/connections/google/callback
    - check the mailbox sync cron runs on Vercel and logs emails and meetings against the right people
    - check "Sign in with Google" works if it is switched on, using https://atlas.reign.partners/api/auth/callback/google
    - tell Adam if Gmail push needs GMAIL_PUBSUB_TOPIC, and what it would take

## Rules

Plain English. No dashes in any text. No explanation lines under headings. Sentence case. Don't put back anything Adam has removed. Leave the archive purge DRY_RUN and the demo-data script alone.
