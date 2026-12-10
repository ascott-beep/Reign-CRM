import { Badge } from "@/components/ui/badge";
import { label } from "@/lib/labels";

export function StatusBadge({ value }: { value: string | null | undefined }) {
  return <Badge>{label(value)}</Badge>;
}
