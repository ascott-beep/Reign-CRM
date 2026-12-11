import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import * as gmail from "@/lib/gmail-client";
import type { SessionUser } from "@/lib/permissions";

/**
 * Round 11 Pack C2 E4.4 "clicking downloads it through Atlas from the
 * provider" -- file contents are never stored (EmailAttachment is metadata
 * only), so every download fetches the bytes from Gmail by id, using the
 * already-opened thread's own live message/attachment ids (never a stored
 * EmailAttachment row, which has no Gmail message id to fetch with).
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = session.user as SessionUser;

  const owner = request.nextUrl.searchParams.get("owner");
  const messageId = request.nextUrl.searchParams.get("message");
  const attachmentId = request.nextUrl.searchParams.get("attachment");
  const filename = request.nextUrl.searchParams.get("filename") ?? "attachment";
  const mimeType = request.nextUrl.searchParams.get("mime") ?? "application/octet-stream";
  if (!owner || !messageId || !attachmentId) return NextResponse.json({ error: "Missing parameters" }, { status: 400 });

  // E4/E5 privacy rule: only the thread's own mailbox owner can fetch its attachments.
  if (owner !== user.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const connection = await prisma.mailboxConnection.findFirst({ where: { userId: owner, provider: "GOOGLE", status: "ACTIVE" } });
  if (!connection) return NextResponse.json({ error: "Mailbox not connected" }, { status: 404 });

  const data = await gmail.getAttachmentData(connection, messageId, attachmentId).catch(() => null);
  if (!data) return NextResponse.json({ error: "Could not fetch this attachment" }, { status: 502 });

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
      "Content-Length": String(data.length),
    },
  });
}
