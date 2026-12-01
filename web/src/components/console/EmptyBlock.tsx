import { Inbox } from "lucide-react";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";

import { StatePlaceholder } from "@/shell/StatePlaceholder";

/**
 * 空态块：一句「现在没有东西」+ 一句原因，下面铺占位条（设计车道 ④，375 不再
 * 是一屏一句 + 大片空白）。实现从 `pages/EmployeesPage` 搬来，逐字保留；
 * `testId` 是本轮唯一新增的可选 prop（极小变体），只给取证与既有断言一个锚点，
 * 不传时 DOM 与搬前完全一致。
 */
export function EmptyBlock({
  text,
  hint,
  testId,
}: {
  text: string;
  hint: string;
  testId?: string;
}) {
  return (
    <Card data-testid={testId}>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <Inbox className="h-6 w-6 text-muted-foreground" />
        <p className="text-sm font-medium">{text}</p>
        <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>
        {/* 设计车道 ④：空态文案之下铺占位条，375 不再是一屏一句 + 大片空白。 */}
        <StatePlaceholder />
      </CardContent>
    </Card>
  );
}
