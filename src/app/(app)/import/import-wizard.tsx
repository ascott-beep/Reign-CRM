"use client";

import { useState } from "react";
import { StepIndicator } from "./step-indicator";
import { Step1Upload } from "./step1-upload";
import { Step2Match } from "./step2-match";
import { Step3Review } from "./step3-review";
import { RecentImports, type RecentImportRow } from "./recent-imports";
import { startImportAction, saveMappingAction, getReviewDataAction } from "./actions";
import { ENTITY_LABELS } from "@/lib/import/fields";
import type { ColumnMapping, ColumnMatch, ImportEntityTypeKey, RowPreview } from "@/lib/import/types";

type WizardState =
  | { step: 1 }
  | { step: 2; jobId: string; headers: string[]; totalRows: number; matches: ColumnMatch[]; filename: string }
  | { step: 3; jobId: string; originalFilename: string; rows: RowPreview[] };

export function ImportWizard({ recentImports }: { recentImports: RecentImportRow[] }) {
  const [entityType, setEntityType] = useState<ImportEntityTypeKey>("PERSON");
  const [state, setState] = useState<WizardState>({ step: 1 });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);

  async function handleFileChosen(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const result = await startImportAction(entityType, formData);
      if (result.skipToReview) {
        setLoadingReview(true);
        const review = await getReviewDataAction(result.jobId);
        setState({ step: 3, jobId: result.jobId, originalFilename: file.name, rows: review.rows });
        setLoadingReview(false);
      } else {
        setState({ step: 2, jobId: result.jobId, headers: result.headers, totalRows: result.totalRows, matches: result.matches, filename: file.name });
      }
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Couldn't read that file.");
    } finally {
      setUploading(false);
    }
  }

  async function handleMappingContinue(jobId: string, filename: string, mapping: ColumnMapping) {
    setLoadingReview(true);
    try {
      await saveMappingAction(jobId, mapping);
      const review = await getReviewDataAction(jobId);
      setState({ step: 3, jobId, originalFilename: filename, rows: review.rows });
    } finally {
      setLoadingReview(false);
    }
  }

  const { plural } = ENTITY_LABELS[entityType];
  const breadcrumb = state.step === 1 ? "Settings" : "Settings / Import";
  const title = state.step === 1 ? "Import" : `Import ${plural}`;

  return (
    <div>
      <p className="text-[13px] text-[var(--color-ink-subtle)]">{breadcrumb}</p>
      <h1 className="mb-5 mt-1 text-[26px] font-light leading-tight tracking-[-0.01em] text-[var(--color-ink)]">{title}</h1>
      <StepIndicator current={state.step} />

      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1">
          {state.step === 1 ? (
            <Step1Upload entityType={entityType} onEntityTypeChange={setEntityType} onFileChosen={handleFileChosen} uploading={uploading || loadingReview} error={uploadError} />
          ) : null}

          {state.step === 2 ? (
            <Step2Match
              entityType={entityType}
              filename={state.filename}
              totalRows={state.totalRows}
              matches={state.matches}
              onBack={() => setState({ step: 1 })}
              onContinue={(mapping) => handleMappingContinue(state.jobId, state.filename, mapping)}
              saving={loadingReview}
            />
          ) : null}

          {state.step === 3 ? (
            <Step3Review jobId={state.jobId} entityType={entityType} originalFilename={state.originalFilename} initialRows={state.rows} onBack={() => setState({ step: 1 })} />
          ) : null}
        </div>

        {state.step === 1 ? <RecentImports rows={recentImports} /> : null}
      </div>
    </div>
  );
}
