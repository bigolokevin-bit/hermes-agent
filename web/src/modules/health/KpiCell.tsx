/**
 * 骨架 health pane 顶部四格里的一格：11px 标签 + 大字 + 一行副行。
 *
 * 缺读口时值就是「—」，缺口只由所在卡的可用性块声明一次，这里不再复述原因（副行留空）。
 * 单独成文件是因为顶部格子里有一格（检查点）自己带读口、自己带失败态，
 * 与其余三格分处两个组件，样式却必须逐字一致。
 */
export function Kpi({
  label,
  value,
  detail,
  tone,
  testid,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "ok" | "warn" | "bad";
  testid: string;
}) {
  return (
    <div className="hlt5-kpi">
      <span className="hlt5-kpi-k">{label}</span>
      <b className={`hlt5-kpi-v${tone ? ` is-${tone}` : ""}`} data-testid={testid}>{value}</b>
      {/* 副行只做悬停说明：工程串（路由、字节数原值）进 title，不上屏。 */}
      {detail ? <span className="hlt5-kpi-d" title={detail}>{detail}</span> : null}
    </div>
  );
}
