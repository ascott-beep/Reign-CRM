import { CvPreviewPanel, type CvVersion } from "./cv-preview-panel";
import { CandidateDocumentsPanel, type CandidateDocumentRow } from "./candidate-documents-panel";

/** Round 8 Part D (R8CandidateCV): the candidate's "CV and documents" tab -- CV preview + toolbar on the left, every document on the person on the right. */
export function CvDocumentsTab({ personId, cvVersions, documents }: { personId: string; cvVersions: CvVersion[]; documents: CandidateDocumentRow[] }) {
  return (
    <div className="flex flex-wrap items-start gap-4">
      <CvPreviewPanel personId={personId} versions={cvVersions} />
      <CandidateDocumentsPanel personId={personId} documents={documents} />
    </div>
  );
}
