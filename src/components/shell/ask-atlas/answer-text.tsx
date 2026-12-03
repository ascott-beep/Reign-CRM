import Link from "next/link";
import { Fragment } from "react";
import { RECORD_TOKEN_RE } from "@/lib/ask-atlas-tokens";

const BASE_PATH: Record<string, string> = {
  person: "/people",
  organization: "/organisations",
  opportunity: "/opportunities",
  mandate: "/mandates",
};

/**
 * Round 9 bug (R9AskAnswer): the system prompt tells the model to write
 * plain prose, but belt and braces -- strip raw markdown syntax the model
 * might still slip in (bold asterisks, bullet "- "/"* " line starts)
 * before the record-token parsing below, so it never reaches the screen
 * as literal "**" or "- ".
 */
function stripMarkdown(raw: string): string {
  return raw
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .split("\n")
    .map((line) => line.replace(/^\s*[-*]\s+/, ""))
    .join("\n");
}

/** Round 2 section 8 "Every record named in an answer is a link" — parses the [[type:id:Label]] tokens Ask Atlas is instructed to emit, no markdown dependency needed. Round 4 screen 02: these render in the AI blue, underlined, not the general accent colour. */
export function AnswerText({ text: rawText }: { text: string }) {
  const text = stripMarkdown(rawText);
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  const token = new RegExp(RECORD_TOKEN_RE);
  while ((match = token.exec(text))) {
    const [full, type, id, label] = match;
    if (match.index > lastIndex) parts.push(<Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>);
    const basePath = BASE_PATH[type ?? ""] ?? "/";
    parts.push(
      <Link key={key++} href={`${basePath}/${id}`} className="font-medium text-[var(--color-ai-icon)] underline underline-offset-2">
        {label}
      </Link>,
    );
    lastIndex = match.index + full.length;
  }
  if (lastIndex < text.length) parts.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);

  return <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-ink)]">{parts}</p>;
}
