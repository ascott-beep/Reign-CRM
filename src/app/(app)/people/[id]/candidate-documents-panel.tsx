import { formatShortDate } from "@/lib/datetime";
import { DocumentDropzone } from "../../documents/document-dropzone";
import { CandidateDocumentRowMenu } from "./candidate-document-row-menu";

export type CandidateDocumentRow = {
  id: string;
  filename: string;
  mimeType: string;
  category: string;
  versionNumber: number;
  isCurrentVersion: boolean;
  uploadedAt: string;
};

/** Round 8 Part D (R8CandidateCV): the CV tab's right-hand "Documents" panel -- every document on the person, a "⋯" menu per row, and a drop zone below. */
export function CandidateDocumentsPanel({ personId, documents }: { personId: string; documents: CandidateDocumentRow[] }) {
  return (
    <aside className="flex w-[300px] shrink-0 flex-col gap-3">
      <h3 className="m-0 text-sm font-medium">Documents</h3>
      <div className="flex flex-col gap-1">
        {documents.map((d) => (
          <div key={d.id} className="flex items-center gap-2.5 rounded-[6px] px-1 py-1.5 hover:bg-[var(--color-active)]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-sunk)] text-[9px] font-semibold text-[var(--color-muted)]">
              {d.mimeType === "application/pdf" ? "PDF" : "DOC"}
            </span>
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[13px] text-[var(--color-ink)]">{d.filename}</p>
              <p className="m-0 text-[12px] text-[var(--color-ink-subtle)]">{d.category === "CV" ? `Version ${d.versionNumber} · ` : ""}{formatShortDate(d.uploadedAt)}</p>
            </div>
            <CandidateDocumentRowMenu documentId={d.id} personId={personId} displayName={d.filename} isCurrentCv={d.category === "CV" && d.isCurrentVersion} />
          </div>
        ))}
      </div>
      <DocumentDropzone linkField="personId" linkId={personId} />
    </aside>
  );
}
