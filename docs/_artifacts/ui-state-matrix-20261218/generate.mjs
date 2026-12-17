#!/usr/bin/env node
// 控制台模块 × 四态覆盖矩阵生成器（批 14 形制补强版）
//
// 目的：把「这页有没有 loading / empty / error / forbidden 四态」从人工印象
// 变成可复核的源码盘点：每个模块扫 web/src/modules/<模块>/**/*.tsx 里的状态锚点，
// 输出命中条数与 file:line 证据，供后续批次的工单挑项。
//
// 批 14 修的是「形制漏命中」：旧版只认 `k === "empty"` 这类字面量，于是把
//   · `EmptyRoleRow`（identity 角色空态组件）
//   · `phase === "error"` / `kind: "error" | "denied" | "login"`（settings / tools 状态机）
//   · `matrixRows.length === 0`（identity 空表）
// 这类**同样是状态**的写法漏成「—」，看起来像功能缺失。本版按「状态语义」归类：
//   锚点可以是组件名（EmptyBlock/ErrorStateBlock/StatePlaceholder/Skeleton…）、
//   状态字面量（loading/empty/error/denied 出现在 k / phase / kind / status 判定里）、
//   DOM 语义（aria-busy / role="alert" / role="status"）、以及权限字样（403/denied/无权/只读）。
//
// 口径（写进产物头部，避免被当成测试结论）：
//   · 只读源码，不跑测试，不启服务；「有锚点」≠「有测试钉住」。
//   · 「—」= 该类锚点 0 命中。它**只有在人工读过该模块状态机之后**才可判为缺口；
//     `demo-tenant`（静态示例页）与 `work`/`system`（无 tsx，路由别名或子面组合）属结构原因。
//   · 数字是命中条数，不是覆盖用例数。
//
// 用法：node docs/_artifacts/ui-state-matrix-20261218/generate.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
const ROOT = new URL("../../../", import.meta.url).pathname;
const SRC = join(ROOT, "web", "src", "modules");
const OUT = join(ROOT, "docs", "_artifacts", "ui-state-matrix-20261218", "state-matrix.md");

const STATES = {
  loading: [/aria-busy/i, /Skeleton/i, /\bk\s*===\s*["']loading["']/, /phase\s*[:=]\s*["']loading["']/, /\bloading\b/i],
  empty: [/EmptyBlock/, /EmptyRoleRow/, /EmptyStateBlock/, /StatePlaceholder/, /\bk\s*===\s*["']empty["']/, /phase\s*[:=]\s*["']empty["']/, /kind\s*[:=][^;\n]{0,40}["']empty["']/, /\.length\s*===\s*0/, /\bisEmpty\b/, /\bempty\b/i],
  error: [/ErrorStateBlock/, /role=["']alert["']/, /\bk\s*===\s*["']error["']/, /phase\s*[:=]\s*["']error["']/, /kind\s*[:=][^;\n]{0,60}["']error["']/, /\.status\s*>=\s*400/, /\bfailed\b/i, /\berror\b/i],
  denied: [/EmptyRoleRow/, /failureCopy\(["']forbidden["']\)/, /\b403\b/, /forbidden/i, /\bdenied\b/i, /无权/, /read_?only/i, /\blogin\b/i, /notWired/, /未接入/],
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(full);
  }
  return out;
}

const rows = [];
for (const module of readdirSync(SRC).sort()) {
  const dir = join(SRC, module);
  if (!statSync(dir).isDirectory()) continue;
  const files = walk(dir);
  const hits = { loading: [], empty: [], error: [], denied: [] };
  for (const file of files) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const [state, patterns] of Object.entries(STATES)) {
          if (patterns.some((re) => re.test(line))) {
            hits[state].push(`${relative(join(ROOT, "web", "src"), file)}:${i + 1}  ${line.trim().slice(0, 96)}`);
          }
        }
      });
  }
  rows.push({ module, tsx: files.length, hits });
}

const cell = (list) => (list.length ? `${list.length} 处` : "—");
const table = [
  "| 模块 | tsx | loading | empty | error | forbidden/未接入 |",
  "|---|---|---|---|---|---|",
  ...rows.map((r) => `| \`${r.module}\` | ${r.tsx} | ${cell(r.hits.loading)} | ${cell(r.hits.empty)} | ${cell(r.hits.error)} | ${cell(r.hits.denied)} |`),
];

const gaps = rows.filter((r) => r.tsx > 0 && Object.values(r.hits).some((l) => l.length === 0));
const evidence = rows
  .filter((r) => r.tsx > 0)
  .map((r) => {
    const lines = Object.entries(r.hits)
      .filter(([, l]) => l.length)
      .map(([state, l]) => `  - **${state}**（${l.length} 处，前 6 条）\n${l.slice(0, 6).map((x) => `    - \`${x}\``).join("\n")}`);
    return `### \`${r.module}\`\n${lines.join("\n") || "  - 无命中"}`;
  });

const out = `# 控制台模块 × 四态覆盖矩阵（批 14 形制补强版，机器盘点）

> 只读产出：逐模块扫 tsx 源码里的状态锚点，不冒充测试结论。
> 「—」= 该类锚点 0 命中；判为缺口前须人工读过该模块状态机（\`demo-tenant\` 是静态示例页、
> \`work\`/\`system\` 无 tsx，属结构原因，不按缺口算）。
> 数字 = 命中条数，不是覆盖用例数。生成器：\`docs/_artifacts/ui-state-matrix-20261218/generate.mjs\`。

## 1. 总表

${table.join("\n")}

## 2. 形制说明（批 14 补强）

旧版只认 \`k === "empty"\` 之类字面量，把下列**同样承载状态**的写法漏成「—」，本版已识别：

- 组件名锚点：\`EmptyBlock\` / \`EmptyRoleRow\` / \`EmptyStateBlock\` / \`StatePlaceholder\` / \`Skeleton\`
- 状态机相位：\`phase === "error" | "empty" | "loading"\`、\`kind: "error" | "denied" | "login"\`
- DOM 语义：\`aria-busy\`、\`role="alert"\`、\`role="status"\`
- 空表判据：\`.length === 0\`（表格/列表空态常在渲染前判长度）
- 权限字样：\`403\` / \`denied\` / \`无权\` / \`read_only\` / \`failureCopy('forbidden')\` / \`notWired\` / \`未接入\`

## 3. 命中「—」的模块（缺口候选，需人工复核）

${gaps.length ? gaps.map((r) => `- \`${r.module}\`：缺 ${Object.entries(r.hits).filter(([, l]) => !l.length).map(([s]) => s).join(" / ")}`).join("\n") : "- 无（所有有 tsx 的模块四类均有至少 1 条锚点）"}

## 4. 逐模块证据（每类前 6 条）

${evidence.join("\n\n")}
`;

writeFileSync(OUT, out);
console.log(`写出 ${relative(ROOT, OUT)}：${out.split("\n").length} 行 / ${out.length} 字节`);
console.log(`模块 ${rows.length} 个；缺口候选 ${gaps.length} 个`);
