-- Round 11 Pack B fix 1: every signal list shows IntelligenceItem.title as a
-- headline, but the research agent used to write its whole summary straight
-- into title -- no code change can fix an already-saved row, so this moves
-- any title over 12 words into the front of details (ahead of whatever was
-- already there, e.g. a "Likely role:" line) and replaces title with its
-- first 12 words.

UPDATE "IntelligenceItem"
SET
  "details" = CASE
    WHEN "details" IS NOT NULL AND "details" <> '' THEN "title" || E'\n\n' || "details"
    ELSE "title"
  END,
  "title" = array_to_string((regexp_split_to_array(trim("title"), '\s+'))[1:12], ' ')
WHERE array_length(regexp_split_to_array(trim("title"), '\s+'), 1) > 12;
