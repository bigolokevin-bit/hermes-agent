// 拿证专用临时入口（不提交）：?variant=before-* 渲染 git show 04b6176dda 里的原文，
// ?variant=after-* 渲染搬迁后的真实组件——同一份 index.css / tenant.css、同一视口，
// 因此两张图的差异只剩「容器归位」本身，文案逐字相同。
import { createRoot } from "react-dom/client";
import { Inbox } from "lucide-react";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";

import { EmptyBlock } from "@/components/console/EmptyBlock";
import { StatePlaceholder } from "@/shell/StatePlaceholder";
import "@/index.css";
import "@/modules/tenant/tenant.css";

const EMP_TEXT = "暂无数字员工";
const EMP_HINT =
  "这台机器还没有接入任何数字员工。请联系管理员在后台开通后再刷新本页。";
const TEN_TEXT = "这个账号当前还没有可展示的用量";
const TEN_HINT =
  "员工统计与运行统计都没有给出可用的当前用量；额度上限仍未接入，不用 0 代替缺失的额度。";

/** 搬前原文：web/src/pages/EmployeesPage.tsx（04b6176dda）第 604-616 行逐字。 */
function OldEmployeesEmpty() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <Inbox className="h-6 w-6 text-muted-foreground" />
        <p className="text-sm font-medium">{EMP_TEXT}</p>
        <p className="max-w-sm text-xs text-muted-foreground">{EMP_HINT}</p>
        <StatePlaceholder />
      </CardContent>
    </Card>
  );
}

/** 搬前原文：web/src/modules/tenant/TenantQuotaPage.tsx（04b6176dda）空态卡。 */
function OldTenantEmpty() {
  return (
    <Card className="ten4-card" data-testid="ten4-empty">
      <CardContent className="ten4-card-body">
        <h2>{TEN_TEXT}</h2>
        <p>{TEN_HINT}</p>
      </CardContent>
    </Card>
  );
}

const VARIANT = new URLSearchParams(window.location.search).get("variant") ?? "before-employees";

function Body() {
  return (
    <div className="min-h-[520px] w-full bg-background p-6 text-foreground">
      {VARIANT === "before-employees" ? <OldEmployeesEmpty /> : null}
      {VARIANT === "after-employees" ? (
        <EmptyBlock text={EMP_TEXT} hint={EMP_HINT} testId="empty-employees" />
      ) : null}
      {VARIANT === "before-tenant" ? <OldTenantEmpty /> : null}
      {VARIANT === "after-tenant" ? (
        <EmptyBlock text={TEN_TEXT} hint={TEN_HINT} testId="ten4-empty" />
      ) : null}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Body />);
