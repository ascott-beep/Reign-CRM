import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/permissions";

/**
 * Round 6 P6: the person form needs to show a portfolio company's owning
 * fund read-only, right next to the "Current company" field, as soon as
 * that company is chosen -- the same CURRENT_INVESTOR_IN relationship the
 * organisation record page resolves "Owned by" from.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ owner: null }, { status: 401 });
  const user = session.user as SessionUser;
  const { id } = await params;

  const org = await prisma.organization.findFirst({ where: { id, workspaceId: user.workspaceId }, select: { id: true, type: true } });
  if (!org || org.type !== "PORTFOLIO_COMPANY") return NextResponse.json({ owner: null });

  const rel = await prisma.organizationRelationship.findFirst({
    where: { targetOrganizationId: org.id, type: "CURRENT_INVESTOR_IN", exitDate: null },
    select: { sourceOrganization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ owner: rel ? rel.sourceOrganization : null });
}
