import { Card, CardContent } from "@nous-research/ui/ui/components/card";

export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="加载中">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="h-4 flex-[3] animate-pulse rounded-sm bg-muted/20" />
            <div className="h-4 flex-[2] animate-pulse rounded-sm bg-muted/20" />
            <div className="hidden h-4 flex-[2] animate-pulse rounded-sm bg-muted/20 sm:block" />
            <div className="hidden h-4 flex-[1] animate-pulse rounded-sm bg-muted/20 sm:block" />
            <div className="hidden h-4 flex-[2] animate-pulse rounded-sm bg-muted/20 sm:block" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
