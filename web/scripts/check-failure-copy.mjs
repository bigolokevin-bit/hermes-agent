#!/usr/bin/env node
// 失败态话术账本（棘轮，只许降不许升）。
//
// 由来：docs/_artifacts/failure-copy-inventory.md 盘出 141 个失败态站点，
// 同一个意思有 7 种说法，且约 37 个重试按钮在「缺读口」这类语境里永远无效。
// 批一~批三已把站点迁到 components/console/failureCopy.ts 的七个状态键。
// 这个脚本不是为了拦谁，是为了让「还剩多少没迁」变成一个可复现的读数，
// 而不是每次靠人手写一条 grep 再凭印象报数。
//
// 口径：
//   · 只扫生产码（web/src/**/*.{ts,tsx}），*.test.* 不计——测试里出现
//     「读取失败」是在断言用户可见文案，本身合规。
//   · 已走 failureCopy() 的文件里的字面量算「迁移中」，不重复计负债。
//   · 基线 RATCHET 是当前实测值；升高即红，降低请顺手把基线一起调下来。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");

/**
 * 负债话术：失败态的中文说法，命中且该文件没引 failureCopy 才算未迁。
 *
 * 故意不计「读不到」：它大量出现在「缺失不等于读不到」「读不到就不冒充 0」
 * 这类**解释性说明**里，属合规文案，不是失败态话术；计入会把债数虚高一倍。
 */
const PHRASES = ["读取失败", "加载失败", "没能读取"];
/** 已迁标记文件与工具本体不计负债。 */
const SKIP = [join(SRC, "components", "console", "failureCopy.ts")];

/**
 * 实测基线（2026-12-01，批三落地后）：53 处 / 26 个文件。
 * 其中 modules/metrics/MetricsModulePage.tsx 一家 20 处（批四范围），其余 33 处零散。
 * 升高说明又手搓了新的失败态话术——注意别写成「这次没能读取运行活动」这种
 * 把公共话术换个宾语的第九种说法（metrics:326/331/1359 就是这一类）。
 */
const RATCHET = 53;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const rows = [];
let total = 0;
for (const file of walk(SRC)) {
  if (SKIP.includes(file)) continue;
  const text = readFileSync(file, "utf8");
  if (text.includes("failureCopy(")) continue; // 该站点的失败态已走公共话术
  const lines = text.split("\n");
  const hits = [];
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
    if (PHRASES.some((p) => line.includes(p))) hits.push(`${i + 1}: ${trimmed.slice(0, 70)}`);
  });
  if (hits.length === 0) continue;
  total += hits.length;
  rows.push({ file: relative(SRC, file), count: hits.length, hits });
}

rows.sort((a, b) => b.count - a.count);

console.log(`[check-failure-copy] 未迁失败态话术：${total} 处 / ${rows.length} 个文件（基线 ${RATCHET}）`);
for (const row of rows) {
  console.log(`  ${String(row.count).padStart(3)}  ${row.file}`);
  if (row.count >= 4) for (const h of row.hits.slice(0, 4)) console.log(`        ${h}`);
}

if (total > RATCHET) {
  console.error(
    `\n失败态话术负债从 ${RATCHET} 升到 ${total}：新的失败态请走 components/console/failureCopy.ts 的七个状态键，\n` +
      `不要再造第九种说法。确属新增合理文案时，把本文件的 RATCHET 调低/调高并在提交信息写明理由。`,
  );
  process.exit(1);
}
console.log("OK：话术负债未上升。");
