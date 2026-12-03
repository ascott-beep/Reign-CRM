import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { PermissionDeniedState } from "@/components/shell/states";
import { WorkspaceCard, StaleThresholdsCard, OtherCard } from "./general-settings-form";

/** The purge job's retention window (src/app/api/cron/purge-archived/route.ts) -- fixed in code, not a workspace preference yet. */
const PURGE_AFTER_DAYS = 30;

export default async function SettingsWorkspacePage() {
  const user = await requireUser();
  if (user.role !== "ADMIN") return <PermissionDeniedState description="This page is administrator-only." />;
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: user.workspaceId } });
  const staleThresholds = workspace.staleThresholds as { personDays: number; priorityOrgDays: number; opportunityDays: number; candidateProcessDays: number };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-medium text-[var(--color-ink)]">General</h2>
      </div>

      <div className="flex max-w-2xl flex-col gap-4">
        <WorkspaceCard
          name={workspace.name}
          defaultCurrency={workspace.defaultCurrency}
          updateRatesAutomatically={workspace.updateRatesAutomatically}
          timeZoneLabel="London"
        />
        <StaleThresholdsCard thresholds={staleThresholds} />
        <OtherCard keepDeletedDays={PURGE_AFTER_DAYS} askAiEnabled={workspace.askAtlasEnabled} />
      </div>
    </div>
  );
}
