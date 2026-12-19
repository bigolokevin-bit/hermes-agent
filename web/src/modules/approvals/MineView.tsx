import { Link } from "react-router";

/**
 * console-approvals-trail 2.1：`?view=mine` 承接视图（按勘查降级）。
 *
 * 勘查结论（evidence-0-survey.md）：上游 `list_approvals(assignee,status,limit,cursor,scope)`
 * 只认收件人与状态，**没有 requestedBy / 提审人过滤参数**，控制台也没有「按发起人查询审批」的读口。
 *
 * 因此这一页刻意做窄：只出标题、一句未开放原因、一条恢复指引。
 * - 不渲染任何队列行：复用「全部待办」列表再贴一句说明，等于让人以为在看筛选结果。
 * - 不出现条数/空态插画/重试按钮：这里没有读口失败，「重试」会让人以为上游坏了。
 * - 深链 `?view=mine` 仍解析到这里（URL 参数不被吞），面包屑仍归「审批」模块。
 */
export function MineClosedView() {
  return (
    <section className="apr5-mine" data-testid="apr5-mine-view" data-open="0" aria-labelledby="apr5-mine-title">
      <h2 className="apr5-mine__title" id="apr5-mine-title" data-testid="apr5-mine-title">
        我发起的
      </h2>
      <p className="apr5-mine__reason" data-testid="apr5-mine-reason">
        平台接口 list_approvals 无 requestedBy 参数，本视图暂未开放。
      </p>
      <p className="apr5-mine__hint" data-testid="apr5-mine-hint">
        在
        <Link className="apr5-minilink" to="/approvals?tab=pending" data-testid="apr5-mine-back">
          全部待办
        </Link>
        里按提审人列自行识别，或等平台补过滤参数后自动启用。
      </p>
    </section>
  );
}

export default MineClosedView;
