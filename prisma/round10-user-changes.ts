/**
 * Round 10 item 9a — one-off production changes to the user list, approved
 * by Adam:
 *   1. Change Adam's sign-in email adam@reign.partners -> ascott@reign.partners.
 *      Nothing else about his row changes, and MailboxConnection is keyed by
 *      userId (not email) so his Gmail/Calendar connection is untouched.
 *   2. Create Yagmur Ozkan (yozkan@reign.partners) as a new Admin and send
 *      her an invite the same way Settings > Users does -- same token scheme
 *      (createPasswordToken in src/lib/password-tokens.ts) and the same
 *      Resend call/email copy (sendInviteEmail in src/lib/email.ts), just
 *      reimplemented inline: both of those files import "server-only",
 *      which only resolves inside Next's own bundler, not under plain tsx.
 *      If the email can't send, the invite link is printed so Adam can send
 *      it himself.
 *   3. Yagmur Demir (yagmur@reign.partners): every "current responsibility"
 *      field she holds (organisation/person relationship owner, opportunity/
 *      mandate/candidate-process/intelligence-item owner, activity assigned
 *      owner, task assigned user, saved-view owner) is reassigned to Adam.
 *      Her account is then deactivated (active: false), NOT deleted --
 *      deactivating is the only "remove a user" mechanism this app has
 *      (toggleUserActiveAction), and a hard delete isn't safe here: she is
 *      almost certainly the createdBy/changedBy/actor on years of historical
 *      rows (organisations, people, opportunities, mandates, stage history,
 *      audit log, ...), none of which cascade-delete, so a real DELETE would
 *      either be rejected by a foreign-key constraint or require rewriting
 *      that history to point at Adam instead -- which would misattribute
 *      work he didn't do. Deactivating leaves history accurate and stops her
 *      from being able to sign in or count as a live user, which is what
 *      "remove" means everywhere else in this codebase.
 *
 * SAFETY: defaults to a dry run that only prints what it would do. Nothing
 * is written unless run with --execute. The three steps run in one
 * transaction, so a failure partway through leaves nothing half-applied.
 */
import crypto from "crypto";
import { PrismaClient, Prisma } from "@prisma/client";
import { Resend } from "resend";

const prisma = new PrismaClient();

const ADAM_OLD_EMAIL = "adam@reign.partners";
const ADAM_NEW_EMAIL = "ascott@reign.partners";
const YAGMUR_OZKAN = { email: "yozkan@reign.partners", firstName: "Yagmur", lastName: "Ozkan" };
const YAGMUR_DEMIR_EMAIL = "yagmur@reign.partners";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type Tx = Prisma.TransactionClient;

/** Matches src/lib/password-tokens.ts's createPasswordToken exactly (same hash, same table). */
function hashToken(raw: string) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}
async function createInviteToken(tx: Tx, userId: string) {
  const raw = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  await tx.passwordToken.create({ data: { userId, purpose: "INVITE", tokenHash: hashToken(raw), expiresAt } });
  return raw;
}

function baseUrl() {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

/** Matches src/lib/email.ts's sendInviteEmail (subject, body copy, button) and its emailShell/linkButton helpers. */
async function sendInviteEmail(input: { to: string; firstName: string; url: string; inviterName: string; workspaceName: string; roleLabel: string; replyTo?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(`[email] RESEND_API_KEY not set, would have sent the invite to ${input.to}`);
    return { sent: false as const };
  }
  const linkButton = `<a href="${input.url}" style="display:inline-block;background:#0c2139;color:#ffffff;padding:12px 24px;border-radius:6px;text-decoration:none;font-family:sans-serif;font-size:14px;font-weight:600">Join Atlas</a>`;
  const logo = `<div style="display:flex;align-items:center;gap:8px;margin-bottom:24px">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="#0c2139" xmlns="http://www.w3.org/2000/svg"><path d="M4 4h7v7H4V4zm9 0h7v3h-4v4h-3V4zM4 13h3v4h4v3H4v-7zm9 5v-3h3v-4h4v7h-7z"/></svg>
    <span style="font-size:20px;font-weight:600;color:#0c2139">Atlas</span>
  </div>`;
  const body = `<p style="color:#0c2139;font-size:14px;margin:0 0 16px">Hi ${input.firstName},</p>
    <p style="color:#0c2139;font-size:14px;margin:0 0 24px">${input.inviterName} has invited you to Atlas, the ${input.workspaceName} CRM, as a ${input.roleLabel}.</p>
    <p style="margin:0 0 24px">${linkButton}</p>
    <p style="color:#5d6b7a;font-size:13px;margin:0">This invite works for 7 days. If you weren't expecting it, you can ignore this email.</p>`;
  const html = `<div style="background-color:#eef1f5;padding:32px 16px;font-family:sans-serif">
    <div style="max-width:480px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:32px">
      ${logo}
      ${body}
    </div>
    <p style="max-width:480px;margin:16px auto 0;padding:16px 0 0;border-top:1px solid #d7dee6;color:#8796a8;font-size:12px">Reign Partners &middot; London</p>
  </div>`;
  const resend = new Resend(apiKey);
  await resend.emails.send({ from: "Atlas <noreply@reign.partners>", to: input.to, subject: `${input.inviterName.split(" ")[0]} invited you to Atlas`, html, replyTo: input.replyTo });
  return { sent: true as const };
}

async function main() {
  const execute = process.argv.includes("--execute");
  console.log("Round 10 item 9a: user changes");
  console.log(execute ? "Mode: EXECUTE — this will write the changes listed below." : "Mode: DRY RUN — pass --execute to actually apply them.");
  console.log("");

  const adam = await prisma.user.findFirstOrThrow({ where: { email: ADAM_OLD_EMAIL } });
  console.log(`1. Adam: ${adam.email} -> ${ADAM_NEW_EMAIL} (id ${adam.id}, unchanged otherwise)`);

  const existingOzkan = await prisma.user.findFirst({ where: { workspaceId: adam.workspaceId, email: YAGMUR_OZKAN.email } });
  if (existingOzkan) {
    console.log(`2. Skipping: a user with ${YAGMUR_OZKAN.email} already exists (id ${existingOzkan.id}).`);
  } else {
    console.log(`2. Create ${YAGMUR_OZKAN.firstName} ${YAGMUR_OZKAN.lastName} <${YAGMUR_OZKAN.email}> as Admin, and send an invite.`);
  }

  const yagmurDemir = await prisma.user.findFirst({ where: { workspaceId: adam.workspaceId, email: YAGMUR_DEMIR_EMAIL } });
  if (!yagmurDemir) {
    console.log(`3. No user found with ${YAGMUR_DEMIR_EMAIL} — nothing to reassign or deactivate.`);
  } else {
    console.log(`3. Yagmur Demir (id ${yagmurDemir.id}): reassign her owned records to Adam, then deactivate her account.`);
    const counts = {
      organisationsOwned: await prisma.organization.count({ where: { relationshipOwnerId: yagmurDemir.id } }),
      peopleOwned: await prisma.person.count({ where: { relationshipOwnerId: yagmurDemir.id } }),
      opportunitiesOwned: await prisma.opportunity.count({ where: { ownerId: yagmurDemir.id } }),
      mandatesOwned: await prisma.mandate.count({ where: { ownerId: yagmurDemir.id } }),
      candidateProcessesOwned: await prisma.candidateProcess.count({ where: { ownerId: yagmurDemir.id } }),
      intelligenceItemsOwned: await prisma.intelligenceItem.count({ where: { ownerId: yagmurDemir.id } }),
      activitiesAssigned: await prisma.activity.count({ where: { assignedOwnerId: yagmurDemir.id } }),
      tasksAssigned: await prisma.task.count({ where: { assignedUserId: yagmurDemir.id } }),
      savedViewsOwned: await prisma.savedView.count({ where: { ownerId: yagmurDemir.id } }),
    };
    for (const [label, count] of Object.entries(counts)) console.log(`   - ${label}: ${count}`);
  }

  if (!execute) {
    console.log("\nDry run only — nothing written. Re-run with --execute to apply.");
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: adam.id }, data: { email: ADAM_NEW_EMAIL } });
    await writeAuditLogTx(tx, { workspaceId: adam.workspaceId, actorId: adam.id, entityType: "User", entityId: adam.id, action: "UPDATE", changedFields: { email: [ADAM_OLD_EMAIL, ADAM_NEW_EMAIL] } });

    if (!existingOzkan) {
      const created = await tx.user.create({
        data: { workspaceId: adam.workspaceId, firstName: YAGMUR_OZKAN.firstName, lastName: YAGMUR_OZKAN.lastName, email: YAGMUR_OZKAN.email, role: "ADMIN" },
      });
      await writeAuditLogTx(tx, { workspaceId: adam.workspaceId, actorId: adam.id, entityType: "User", entityId: created.id, action: "CREATE" });

      const workspace = await tx.workspace.findUniqueOrThrow({ where: { id: adam.workspaceId }, select: { name: true } });
      const token = await createInviteToken(tx, created.id);
      const inviteUrl = `${baseUrl()}/set-password?token=${token}&purpose=invite`;
      const { sent } = await sendInviteEmail({
        to: created.email,
        firstName: created.firstName,
        url: inviteUrl,
        inviterName: `${adam.firstName} ${adam.lastName}`,
        workspaceName: workspace.name,
        roleLabel: "Admin",
        replyTo: ADAM_NEW_EMAIL,
      });
      console.log(sent ? `\nInvite emailed to ${created.email}.` : `\nCouldn't send the invite email. Link for ${created.email}:\n${inviteUrl}`);
    }

    if (yagmurDemir) {
      await tx.organization.updateMany({ where: { relationshipOwnerId: yagmurDemir.id }, data: { relationshipOwnerId: adam.id } });
      await tx.person.updateMany({ where: { relationshipOwnerId: yagmurDemir.id }, data: { relationshipOwnerId: adam.id } });
      await tx.opportunity.updateMany({ where: { ownerId: yagmurDemir.id }, data: { ownerId: adam.id } });
      await tx.mandate.updateMany({ where: { ownerId: yagmurDemir.id }, data: { ownerId: adam.id } });
      await tx.candidateProcess.updateMany({ where: { ownerId: yagmurDemir.id }, data: { ownerId: adam.id } });
      await tx.intelligenceItem.updateMany({ where: { ownerId: yagmurDemir.id }, data: { ownerId: adam.id } });
      await tx.activity.updateMany({ where: { assignedOwnerId: yagmurDemir.id }, data: { assignedOwnerId: adam.id } });
      await tx.task.updateMany({ where: { assignedUserId: yagmurDemir.id }, data: { assignedUserId: adam.id } });
      await tx.savedView.updateMany({ where: { ownerId: yagmurDemir.id }, data: { ownerId: adam.id } });

      await tx.user.update({ where: { id: yagmurDemir.id }, data: { active: false } });
      await writeAuditLogTx(tx, {
        workspaceId: adam.workspaceId,
        actorId: adam.id,
        entityType: "User",
        entityId: yagmurDemir.id,
        action: "ARCHIVE",
        changedFields: { reassignedOwnershipTo: adam.id },
      });
    }
  });

  console.log("\nDone.");
}

/** Plain insert, mirroring src/lib/audit.ts's writeAuditLog, but against the open transaction client. */
async function writeAuditLogTx(
  tx: Tx,
  params: { workspaceId: string; actorId: string; entityType: string; entityId: string; action: "CREATE" | "UPDATE" | "ARCHIVE"; changedFields?: Record<string, unknown> },
) {
  await tx.auditLog.create({
    data: {
      workspaceId: params.workspaceId,
      actorId: params.actorId,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      changedFields: (params.changedFields ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
