import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveRestore, Phone } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser, canViewAuditLog, canMergeRecords, canMutate } from "@/lib/permissions";
import { findPersonDuplicates } from "@/lib/duplicates";
import { EmptyState } from "@/components/shell/states";
import { restoreRecordAction } from "@/lib/delete-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Timeline } from "@/components/ui/timeline";
import { TimelineSearchBox } from "@/components/ui/timeline-search";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { label } from "@/lib/labels";
import { countryName } from "@/lib/iso";
import { formatMoney } from "@/lib/utils";
import { noticePeriodDisplayLabel } from "@/lib/notice-period";
import { getPersonTimeline } from "@/lib/timeline";
import { formatDateTime } from "@/lib/datetime";
import { candidateNextStepFallback, candidateNextStepFallbackUrgent, LIVE_MANDATE_STATUSES, mandateStatusLabel } from "@/lib/rules";
import { nextActionStatus } from "@/lib/next-action-status";
import { MergeButton } from "../merge-button";
import { AddToMandateDialog, type MandateOption } from "../add-to-mandate-dialog";
import { PersonOverflowMenu } from "./person-overflow-menu";
import { UploadDocumentDialog } from "../../documents/upload-document-dialog";
import { LogActivityDialog } from "../../activities/log-activity-dialog";
import { RecordViewTracker } from "@/components/shell/record-view-tracker";
import { CreatedToast } from "@/components/shell/created-toast";
import { isAiConfigured } from "@/lib/ai-config";
import { CvCard } from "./cv-card";
import { CvDocumentsTab } from "./cv-documents-tab";
import { RecordDropzone } from "./record-dropzone";
import { PersonTabs } from "./person-tabs";
import { AddCallNotesDialog } from "../../call-notes/add-call-notes-dialog";

/**
 * Older records store the current role as one "Job title, Employer Ltd"
 * headlineOverride string rather than the separate title/company fields the
 * form now submits (the people list page already splits on the comma for
 * the same reason) -- the employment history row's own jobTitle is the
 * clean value when one exists.
 */
function currentTitle(p: { headlineOverride: string | null; employmentHistories: { jobTitle: string }[] }) {
  return p.employmentHistories[0]?.jobTitle || p.headlineOverride?.split(",")[0]?.trim() || null;
}

/** The current employer as a linked organisation when one exists, otherwise just its name (employerNameFallback is free text, never a real record to link to). */
function currentCompany(p: {
  currentOrganizationOverride: { id: string; name: string } | null;
  employmentHistories: { organizationId: string | null; organization: { id: string; name: string } | null; employerNameFallback: string | null }[];
}): { id: string; name: string } | { id: null; name: string } | null {
  if (p.currentOrganizationOverride) return p.currentOrganizationOverride;
  const current = p.employmentHistories[0];
  if (current?.organization) return current.organization;
  if (current?.employerNameFallback) return { id: null, name: current.employerNameFallback };
  return null;
}

/** "linkedin.com/in/nadiahassan" -> "nadiahassan" -- the record card shows the handle, not the full URL. */
function linkedinHandle(url: string): string {
  return url
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/^linkedin\.com\//i, "")
    .replace(/^in\//i, "")
    .replace(/\/$/, "");
}

/** A label/value row that simply doesn't render when the value is empty -- R6 screen 03: empty fields are hidden, never shown as £0. */
function FactRow({ label: rowLabel, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex justify-between gap-3 border-t border-[var(--color-line)] py-2 text-[13px]">
      <span className="shrink-0 text-[var(--color-muted)]">{rowLabel}</span>
      <span className="min-w-0 text-right" style={{ overflowWrap: "anywhere" }}>
        {value}
      </span>
    </div>
  );
}

/** R6 screen 03: "a card with nothing in it shows just its title and 'Add'" -- never a warning box. */
function FactCard({ title, editHref, isEmpty, children }: { title: string; editHref: string; isEmpty: boolean; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-4 pb-2">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-sm font-medium">{title}</h3>
          {isEmpty ? null : (
            <Link href={editHref} className="text-[13px] text-[var(--color-ink2)] no-underline">
              Edit
            </Link>
          )}
        </div>
        {isEmpty ? (
          <Link href={editHref} className="mt-2 inline-block text-[13px] text-[var(--color-ink2)] no-underline">
            Add
          </Link>
        ) : (
          <dl className="mt-1 flex flex-col">{children}</dl>
        )}
      </CardContent>
    </Card>
  );
}

/** Stage badge for a Searches row -- a process that's no longer live (rejected, withdrawn, or its mandate closed) reads "Not progressed", not its old internal stage name. */
function searchStatus(stage: string, mandateStatus: string): { label: string; tone: "warning" | "success" | "neutral" } {
  if (stage === "REJECTED" || stage === "WITHDRAWN" || !(LIVE_MANDATE_STATUSES as readonly string[]).includes(mandateStatus)) {
    return { label: "Not progressed", tone: "neutral" };
  }
  if (stage === "PLACED") return { label: "Placed", tone: "success" };
  if (stage === "CONTACT_REQUIRED") return { label: "Not contacted yet", tone: "warning" };
  if (stage === "SOURCED" || stage === "LONGLISTED") return { label: "Longlist", tone: "neutral" };
  if (stage === "CONTACTED") return { label: "Approached", tone: "neutral" };
  if (stage === "INTERESTED") return { label: "Interested", tone: "neutral" };
  if (stage === "QUALIFIED") return { label: "Qualified", tone: "neutral" };
  if (stage === "SUBMITTED") return { label: "Submitted", tone: "neutral" };
  if (stage === "CLIENT_REVIEW" || stage === "FIRST_INTERVIEW" || stage === "FURTHER_INTERVIEW" || stage === "FINAL_INTERVIEW") {
    return { label: "Client interviews", tone: "neutral" };
  }
  if (stage === "OFFER") return { label: "Offer out", tone: "neutral" };
  return { label: "On hold", tone: "neutral" };
}

export default async function PersonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const person = await prisma.person.findFirst({
    where: { id, workspaceId: user.workspaceId },
    include: {
      relationshipOwner: true,
      createdBy: true,
      candidateProfile: { include: { sectorExperience: { include: { sector: true } } } },
      clientContactProfile: { include: { coveredPortfolioCompanies: { include: { organization: true } } } },
      organizationAssociations: { where: { isCurrent: true }, select: { stakeholderRoles: true }, take: 1 },
      currentOrganizationOverride: true,
      employmentHistories: { include: { organization: true }, orderBy: { startDate: "desc" } },
      practiceAreas: { include: { practiceArea: true } },
      placements: { select: { id: true, mandate: { select: { title: true } } } },
    },
  });
  if (!person) notFound();

  const [timeline, processes, documents, auditLogs, users, liveMandatesRaw, contactMandates, contactOpportunities] = await Promise.all([
    getPersonTimeline(person.id, user.id, user.role),
    prisma.candidateProcess.findMany({
      where: { candidatePersonId: person.id },
      include: { mandate: { include: { hiringOrganization: true } }, primaryNextTask: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.documentPerson.findMany({ where: { personId: person.id }, include: { document: true } }),
    canViewAuditLog(user.role)
      ? prisma.auditLog.findMany({ where: { entityType: "Person", entityId: person.id }, include: { actor: true }, orderBy: { timestamp: "desc" }, take: 50 })
      : Promise.resolve([]),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    prisma.mandate.findMany({
      where: { workspaceId: user.workspaceId, archivedAt: null, status: { in: [...LIVE_MANDATE_STATUSES] } },
      include: { hiringOrganization: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.mandate.findMany({ where: { hiringManagerPersonId: person.id, archivedAt: null }, orderBy: { updatedAt: "desc" } }),
    prisma.opportunity.findMany({ where: { leadContactPersonId: person.id, archivedAt: null }, orderBy: { updatedAt: "desc" } }),
  ]);

  // Round 8 Part E "Add call notes": pre-filled "With" is this record itself; "Add someone" searches the whole workspace.
  const callNotesWithPeopleDefault = [{ id: person.id, firstName: person.firstName, lastName: person.lastName }];
  const allPeopleOptions = await prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 500 });

  const duplicates = canMergeRecords(user.role)
    ? await findPersonDuplicates(user.workspaceId, { firstName: person.firstName, lastName: person.lastName, primaryEmail: person.primaryEmail, linkedinUrl: person.linkedinUrl }, person.id)
    : [];

  // Round 8 Part D -- see cv-card.tsx, cv-documents-tab.tsx: isAiConfigured() is
  // only ever called on the server, and only the resulting boolean is passed
  // down to client components, never the key itself.
  const aiConfigured = isAiConfigured();

  const cvDocuments = documents
    .filter((d) => d.document.category === "CV")
    .map((d) => d.document)
    .sort((a, b) => b.versionNumber - a.versionNumber);
  const currentCv = cvDocuments.find((d) => d.isCurrentVersion) ?? cvDocuments[0] ?? null;
  const cvCardData = currentCv
    ? { id: currentCv.id, filename: currentCv.displayName || currentCv.originalFilename, mimeType: currentCv.mimeType, uploadedAt: currentCv.uploadedAt.toISOString() }
    : null;
  const cvVersions = cvDocuments.map((d) => ({
    id: d.id,
    filename: d.displayName || d.originalFilename,
    mimeType: d.mimeType,
    uploadedAt: d.uploadedAt.toISOString(),
    versionNumber: d.versionNumber,
    isCurrentVersion: d.isCurrentVersion,
  }));
  const candidateDocumentRows = documents
    .map((d) => ({
      id: d.document.id,
      filename: d.document.displayName || d.document.originalFilename,
      mimeType: d.document.mimeType,
      category: d.document.category,
      versionNumber: d.document.versionNumber,
      isCurrentVersion: d.document.isCurrentVersion,
      uploadedAt: d.document.uploadedAt.toISOString(),
    }))
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());

  const isCandidate = person.personCategory === "CANDIDATE" || (!person.personCategory && person.personTypes.includes("CANDIDATE"));
  const isClientContact = person.personCategory === "CLIENT_CONTACT" || (!person.personCategory && person.personTypes.includes("CLIENT_CONTACT"));
  const isPlacedCandidate = person.placements.length > 0;

  const existingStageByMandate = new Map(processes.map((p) => [p.mandateId, p.stage]));
  const mandateOptions: MandateOption[] = liveMandatesRaw.map((m) => ({
    id: m.id,
    title: m.title,
    orgName: m.hiringOrganization.name,
    existingStage: existingStageByMandate.get(m.id) ?? null,
  }));

  const searchRows = processes.map((p) => {
    const status = searchStatus(p.stage, p.mandate.status);
    const notProgressed = status.label === "Not progressed";
    const dotStatus = nextActionStatus(p.primaryNextTask?.dueDate ?? null);
    const nextStepText = notProgressed ? "" : (p.primaryNextTask?.title ?? candidateNextStepFallback(p.stage, person.firstName) ?? "");
    const nextStepUrgent = !notProgressed && (dotStatus === "overdue" || (!p.primaryNextTask && candidateNextStepFallbackUrgent(p.stage)));
    return { process: p, status, nextStepText, nextStepUrgent };
  });

  const company = currentCompany(person);
  const activityLinkContext = { personId: person.id, label: `${person.firstName} ${person.lastName}` };
  const candidateProfile = person.candidateProfile;
  const serializedCandidateProfile = candidateProfile
    ? {
        status: candidateProfile.status,
        rating: candidateProfile.rating,
        currentBaseAmount: candidateProfile.currentBaseAmount?.toString() ?? null,
        currentBaseCurrency: candidateProfile.currentBaseCurrency,
        expectedBaseAmount: candidateProfile.expectedBaseAmount?.toString() ?? null,
        expectedBaseCurrency: candidateProfile.expectedBaseCurrency,
        noticePeriodValue: candidateProfile.noticePeriodValue,
        noticePeriodUnit: candidateProfile.noticePeriodUnit,
        careerSummary: candidateProfile.careerSummary,
        motivation: candidateProfile.motivation,
        consentStatus: candidateProfile.consentStatus,
        legalBasis: candidateProfile.legalBasis,
      }
    : null;

  const packageEmpty =
    !candidateProfile ||
    (!candidateProfile.currentBaseAmount &&
      !candidateProfile.currentBonusPercentage &&
      !candidateProfile.equityType &&
      candidateProfile.noticePeriodValue === null &&
      candidateProfile.openTo.length === 0 &&
      !candidateProfile.lookingStatus &&
      candidateProfile.preferredCountries.length === 0);

  const peEmpty =
    !candidateProfile ||
    (candidateProfile.peBackedRolesCount === null &&
      candidateProfile.exitsDelivered === null &&
      candidateProfile.dealExperience.length === 0 &&
      candidateProfile.sectorExperience.length === 0);

  const contactEmpty = !person.primaryEmail && !person.primaryPhone && !person.linkedinUrl;

  // Round 9 bug 6: the People list's role column falls back to the
  // organisation's own stakeholder role (set from the organisation record,
  // not this one) when there's no ClientContactProfile yet -- this card used
  // to ignore that fallback entirely and say "Add" even when the list was
  // already showing a role for the same person.
  const stakeholderRole = person.organizationAssociations[0]?.stakeholderRoles[0] ?? null;
  const roleAtFirmEmpty =
    !person.clientContactProfile || (!person.clientContactProfile.roleAtFirm && !person.clientContactProfile.decisionRole && !person.clientContactProfile.relationship && !stakeholderRole);
  const coveredCompanies = person.clientContactProfile?.coveredPortfolioCompanies ?? [];

  const searchesTabContent = (
    <>
      {searchRows.length === 0 ? (
        <EmptyState title="No searches yet" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Search</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead>Next step</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {searchRows.map((r) => (
              <TableRow key={r.process.id}>
                <TableCell>
                  <Link href={`/mandates/${r.process.mandateId}`} className="text-[var(--color-accent)]">
                    {r.process.mandate.hiringOrganization.name} · {r.process.mandate.title}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge tone={r.status.tone}>{r.status.label}</Badge>
                </TableCell>
                <TableCell className={r.nextStepUrgent ? "text-[var(--color-warn)]" : undefined}>{r.nextStepText}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <div>
        <h2 className="m-0 mb-2 text-base font-medium">Recent</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <AddCallNotesDialog
            recordContext={{ personId: person.id }}
            withPeopleDefault={callNotesWithPeopleDefault}
            allPeople={allPeopleOptions}
            aiConfigured={aiConfigured}
            trigger={
              <Button variant="secondary">
                <Phone className="h-4 w-4" /> Call notes
              </Button>
            }
          />
          <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Email" defaultType="EMAIL" />
          <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Meeting" defaultType="MEETING" />
          <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Note" defaultType="NOTE" />
        </div>
        <Timeline items={timeline} emptyLabel="Nothing logged yet." />
      </div>
    </>
  );

  const opportunitiesTabContent = (
    <>
      {contactMandates.length === 0 && contactOpportunities.length === 0 ? (
        <EmptyState title="No opportunities or mandates" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contactMandates.map((m) => (
              <TableRow key={m.id}>
                <TableCell>
                  <Badge tone="neutral">Mandate</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/mandates/${m.id}`} className="text-[var(--color-accent)]">
                    {m.title}
                  </Link>
                </TableCell>
                <TableCell>{mandateStatusLabel(m.status)}</TableCell>
              </TableRow>
            ))}
            {contactOpportunities.map((o) => (
              <TableRow key={o.id}>
                <TableCell>
                  <Badge tone="neutral">Opportunity</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/opportunities/${o.id}`} className="text-[var(--color-accent)]">
                    {o.potentialRoleTitle ?? o.name}
                  </Link>
                </TableCell>
                <TableCell>{label(o.stage)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );

  const timelineTabContent = (
    <TimelineSearchBox items={timeline} emptyLabel="Nothing logged yet.">
      <div className="mb-3 flex flex-wrap gap-2">
        <AddCallNotesDialog
          recordContext={{ personId: person.id }}
          withPeopleDefault={callNotesWithPeopleDefault}
          allPeople={allPeopleOptions}
          aiConfigured={aiConfigured}
          trigger={
            <Button variant="secondary">
              <Phone className="h-4 w-4" /> Call notes
            </Button>
          }
        />
        <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Email" defaultType="EMAIL" />
        <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Meeting" defaultType="MEETING" />
        <LogActivityDialog users={users} currentUserId={user.id} linkContext={activityLinkContext} trigger="Note" defaultType="NOTE" />
      </div>
    </TimelineSearchBox>
  );

  const documentsTabContent = isCandidate ? (
    <CvDocumentsTab personId={person.id} cvVersions={cvVersions} documents={candidateDocumentRows} />
  ) : (
    <>
      <div className="mb-3 flex justify-end">
        <UploadDocumentDialog linkField="personId" linkId={person.id} />
      </div>
      {documents.length === 0 ? (
        <EmptyState title="No documents" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Version</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {documents.map((d) => (
              <TableRow key={d.id}>
                <TableCell>
                  <a href={`/api/documents/${d.documentId}/download`} className="text-[var(--color-accent)]">
                    {d.document.displayName}
                  </a>
                </TableCell>
                <TableCell>{label(d.document.category)}</TableCell>
                <TableCell>
                  v{d.document.versionNumber} {d.document.isCurrentVersion ? <Badge tone="success">Current</Badge> : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );

  const auditTabContent = (
    <>
      {isCandidate && candidateProfile ? (
        <div>
          <h2 className="m-0 mb-2 text-base font-medium">Consent</h2>
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-[13.5px]">
                  {label(candidateProfile.consentStatus)} · {label(candidateProfile.legalBasis)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
      {auditLogs.length === 0 ? (
        <EmptyState title="No audit history" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Timestamp</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {auditLogs.map((a) => (
              <TableRow key={a.id}>
                <TableCell>{label(a.action)}</TableCell>
                <TableCell>{a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : "System"}</TableCell>
                <TableCell>{formatDateTime(a.timestamp)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );

  const asideContent = (
    <>
      {isCandidate ? <CvCard personId={person.id} personName={`${person.firstName} ${person.lastName}`} firstName={person.firstName} cv={cvCardData} aiConfigured={aiConfigured} /> : null}

      <FactCard title="Contact" editHref={`/people/${person.id}/edit`} isEmpty={contactEmpty}>
        <FactRow
          label="Email"
          value={
            person.primaryEmail ? (
              <a href={`mailto:${person.primaryEmail}`} className="text-[var(--color-ink)]">
                {person.primaryEmail}
              </a>
            ) : (
              ""
            )
          }
        />
        <FactRow label="Mobile" value={person.primaryPhone ?? ""} />
        <FactRow
          label="LinkedIn"
          value={
            person.linkedinUrl ? (
              <a href={person.linkedinUrl} target="_blank" rel="noreferrer" className="text-[var(--color-ink)]">
                {linkedinHandle(person.linkedinUrl)}
              </a>
            ) : (
              ""
            )
          }
        />
      </FactCard>

      {isCandidate ? (
        <>
          <FactCard title="Package and move" editHref={`/people/${person.id}/edit`} isEmpty={packageEmpty}>
            <FactRow label="Base" value={formatMoney(candidateProfile?.currentBaseAmount ?? null, candidateProfile?.currentBaseCurrency ?? null)} />
            <FactRow label="Bonus" value={candidateProfile?.currentBonusPercentage ? `${candidateProfile.currentBonusPercentage}%` : ""} />
            <FactRow label="Equity" value={candidateProfile?.equityType ? label(candidateProfile.equityType) : ""} />
            <FactRow label="Notice" value={noticePeriodDisplayLabel(candidateProfile?.noticePeriodValue ?? null, candidateProfile?.noticePeriodUnit ?? null)} />
            <FactRow label="Open to" value={candidateProfile?.openTo.map((o) => label(o)).join(", ") ?? ""} />
            <FactRow label="Status" value={candidateProfile?.lookingStatus ? label(candidateProfile.lookingStatus) : ""} />
            <FactRow label="Will work in" value={candidateProfile?.preferredCountries.map((c) => countryName(c)).join(", ") ?? ""} />
          </FactCard>

          <FactCard title="PE experience" editHref={`/people/${person.id}/edit`} isEmpty={peEmpty}>
            <FactRow label="PE-backed roles" value={candidateProfile?.peBackedRolesCount ?? ""} />
            <FactRow label="Exits" value={candidateProfile?.exitsDelivered ?? ""} />
            <FactRow label="Deals" value={candidateProfile?.dealExperience.map((d) => label(d)).join(", ") ?? ""} />
            <FactRow label="Sectors" value={candidateProfile?.sectorExperience.map((s) => s.sector.name).join(", ") ?? ""} />
          </FactCard>
        </>
      ) : null}

      {isClientContact ? (
        <>
          <FactCard title="Role at the firm" editHref={`/people/${person.id}/edit`} isEmpty={roleAtFirmEmpty}>
            <FactRow label="Role" value={person.clientContactProfile?.roleAtFirm ? label(person.clientContactProfile.roleAtFirm) : stakeholderRole ? label(stakeholderRole) : ""} />
            <FactRow label="Decision role" value={person.clientContactProfile?.decisionRole ? label(person.clientContactProfile.decisionRole) : ""} />
            <FactRow label="Relationship" value={person.clientContactProfile?.relationship ? label(person.clientContactProfile.relationship) : ""} />
          </FactCard>

          <Card>
            <CardContent className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <h3 className="m-0 text-sm font-medium">What they hire</h3>
                {coveredCompanies.length > 0 ? (
                  <Link href={`/people/${person.id}/edit`} className="text-[13px] text-[var(--color-ink2)] no-underline">
                    Edit
                  </Link>
                ) : null}
              </div>
              {coveredCompanies.length === 0 ? (
                <Link href={`/people/${person.id}/edit`} className="mt-2 inline-block text-[13px] text-[var(--color-ink2)] no-underline">
                  Add
                </Link>
              ) : (
                <ul className="mt-1 flex flex-col">
                  {coveredCompanies.map((c) => (
                    <li key={c.id} className="border-t border-[var(--color-line)] py-2 text-[13px]">
                      <Link href={`/organisations/${c.organizationId}`} className="text-[var(--color-accent)]">
                        {c.organization.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {!isCandidate && !isClientContact && person.employmentHistories.length === 0 && !company ? (
        <Card>
          <CardContent className="p-4">
            <h3 className="m-0 mb-1 text-sm font-medium">Organisation</h3>
            <Link href={`/people/${person.id}/edit`} className="mt-1 inline-block text-[13px] text-[var(--color-ink2)] no-underline">
              Add
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {user.role === "ADMIN" && person.archivedAt ? (
        <form action={() => restoreRecordAction("PERSON", person.id)}>
          <Button type="submit" variant="secondary" className="w-full">
            <ArchiveRestore className="h-[14px] w-[14px]" /> Restore
          </Button>
        </form>
      ) : null}
    </>
  );

  const body = (
    <div className="flex flex-col gap-6">
      <RecordViewTracker type="person" id={person.id} label={`${person.firstName} ${person.lastName}`} meta={currentTitle(person) ?? ""} href={`/people/${person.id}`} />
      <CreatedToast />

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[13px] text-[var(--color-muted)]">
            <Link href="/people" className="text-[var(--color-muted)] no-underline">
              People
            </Link>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="m-0 text-[26px] font-light leading-tight tracking-[-0.01em]">
              {person.firstName} {person.lastName}
            </h1>
            <Badge tone="outline">{isCandidate ? "Candidate" : isClientContact ? "Client contact" : "Other"}</Badge>
            {person.doNotContact ? <Badge tone="danger">Do Not Contact</Badge> : null}
            {person.archivedAt ? <Badge tone="neutral">Archived</Badge> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-[var(--color-ink2)]">
            {currentTitle(person) || company ? (
              <span>
                {currentTitle(person)}
                {company ? (
                  <>
                    {currentTitle(person) ? " at " : "At "}
                    {company.id ? (
                      <Link href={`/organisations/${company.id}`} className="text-[var(--color-ink2)] underline">
                        {company.name}
                      </Link>
                    ) : (
                      company.name
                    )}
                  </>
                ) : null}
              </span>
            ) : null}
            {person.city ? (
              <>
                <span className="text-[var(--color-muted)]">·</span>
                <span>{person.city}</span>
              </>
            ) : null}
            {person.practiceAreas.map((pa) => (
              <Badge key={pa.practiceAreaId} tone="neutral">
                {pa.practiceArea.name}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <AddCallNotesDialog recordContext={{ personId: person.id }} withPeopleDefault={callNotesWithPeopleDefault} allPeople={allPeopleOptions} aiConfigured={aiConfigured} />
          {isCandidate ? <AddToMandateDialog candidatePersonId={person.id} mandates={mandateOptions} /> : null}
          <PersonOverflowMenu
            personId={person.id}
            personName={`${person.firstName} ${person.lastName}`}
            firstName={person.firstName}
            canEdit={canMutate(user.role)}
            canRecordConsent={canMutate(user.role)}
            canManage={user.role === "ADMIN"}
            isCandidate={isCandidate}
            isPlacedCandidate={isPlacedCandidate}
            mandateTitle={person.placements[0]?.mandate.title ?? null}
            candidateProfile={serializedCandidateProfile}
          />
        </div>
      </header>

      {duplicates.length > 0 ? (
        <section className="rounded-[6px] border border-[var(--color-warn)] bg-[var(--color-warn-bg)] px-[22px] py-4">
          <p className="mb-2 text-sm font-medium text-[var(--color-warn)]">Possible duplicate records</p>
          <ul className="flex flex-col gap-2">
            {duplicates.map((d) => (
              <li key={d.id} className="flex items-center justify-between text-sm">
                <Link href={`/people/${d.id}`} className="text-[var(--color-accent)]">
                  {d.firstName} {d.lastName} · {d.reason}
                </Link>
                <MergeButton survivorId={person.id} duplicateId={d.id} duplicateName={`${d.firstName} ${d.lastName}`} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <PersonTabs
        defaultTab={isCandidate ? "searches" : "timeline"}
        fullWidthTabs={isCandidate ? ["documents"] : []}
        tabs={[
          ...(isCandidate ? [{ value: "searches", label: "Searches" }] : []),
          ...(isClientContact ? [{ value: "opportunities", label: "Opportunities and mandates" }] : []),
          { value: "timeline", label: "Timeline" },
          { value: "documents", label: isCandidate ? "CV and documents" : "Documents" },
          ...(canViewAuditLog(user.role) ? [{ value: "audit", label: "Audit" }] : []),
        ]}
        contents={{
          ...(isCandidate ? { searches: searchesTabContent } : {}),
          ...(isClientContact ? { opportunities: opportunitiesTabContent } : {}),
          timeline: timelineTabContent,
          documents: documentsTabContent,
          ...(canViewAuditLog(user.role) ? { audit: auditTabContent } : {}),
        }}
        aside={asideContent}
      />
    </div>
  );

  // Round 8 Part D: "Dropping a file anywhere on a candidate record adds it."
  return isCandidate ? <RecordDropzone personId={person.id}>{body}</RecordDropzone> : body;
}
