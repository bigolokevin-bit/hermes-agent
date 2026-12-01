import { Badge } from "@nous-research/ui/ui/components/badge";

import { statusHit, type StatusHit } from "./fields";

export function StatusBadge({
  value,
  table,
  unknownLabel,
}: {
  value: unknown;
  table: Record<string, StatusHit>;
  unknownLabel?: string;
}) {
  const hit = statusHit(value, table);
  if (!hit) {
    const known = typeof value === "string" && value.trim();
    if (unknownLabel && known) {
      // R5 item 5: an unrecognised API value is 「待核实」, never a guess.
      return (
        <Badge tone="outline" title={value}>
          {unknownLabel}
        </Badge>
      );
    }
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <Badge tone={hit.tone} title={typeof value === "string" ? value : undefined}>
      {hit.label}
    </Badge>
  );
}
