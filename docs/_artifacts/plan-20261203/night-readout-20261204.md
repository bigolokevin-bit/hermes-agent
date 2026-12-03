# 夜班读out · 2026-12-04（本车道：mac015-studio / ses_dc22…SpA）

工作树 `/Users/kevin_studio/Projects/forks/hermes-agent`（分支 `lane/hermes-console`），
并联车道 `ses_e3b112a09ffeenCqcy9OG1tKUl` 整夜在同一棵树上施工（7h+），本车道只取不相交写域。
本文件是「这一夜到底改了哪些真东西、哪些还没生效」的单一入口；逐条证据在
`docs/_artifacts/plan-20261203/decisions-resolved-20261204.md`。

## 一、已提交并推送（sha 均已 ls-remote 回读）

| 格 | 提交 | 一句话 |
|---|---|---|
| ② 域服务唯一事实源 | bff `34ae1b53` + `472bea18` | 裁定 bff 为真身 + 漂移闸 `scripts/check-domain-copies.py`；域/runtime 基址默认值 8000/8001（空端口）改 8101/8103；`/api/effective-config` 不再发明 `liveConfig` |
| ④ employee-live-config | `daeb82240e` | 归档并逐条撤回三条 SHALL（被 P1「配置即版本」取代）；证据基线删 3 条冻结 |
| ⑤ 受管标记语义 | `8706d44996` | `soulIsOurs()`：删标记即还权；无标记时只认逐字等于默认档（克隆遗留）才改写，读不到 fail-closed；新用例 |
| ⑥ 重启权归属 | l7-ops `f27e6ce7c3` | `launchd_loaded()` 实查 + 非 self 服务只探针不重启；`--supervisors`/`--probe-only`；`KEEPALIVE-SUPERVISOR.md` |
| ⑥b bff 看护 | l7-ops `2c4f5178f9` | 8092 纳入 SERVICES，401 按 fail-closed 记 ok，走 `console.sh bff stop/start` |
| ③ 孤儿模块 | `250d8d8253` | 删 `modules/channels`（8→7），基线/注释同步；models/skills/tools 有据不删 |
| ⑨ 写口实名 | l7-ops `0001fae47d` | Origin 同站收口（403 `console.csrf_origin`）+ 11 例回归网 |
| ⑨附 临港验证 | `9582f667c6` | 9123 起 HEAD 实例实测：写 401/403 成立；纠正「OPTIONS 匿名 405」为 **401 `identity-check-failed`** |
| ⑨丙 提案面板 | `5559ed6d9f` + `e2655d1156` | 空态主语跟筛选走；批准后重读比对 `versionId` 三态 |
| ⑨丁 提案面板 | `8df2340844` + `3a4e1d55d5` | 重读后仍待审 → 把成功条降级为错误条，切断二次批准诱因 |
| ⑨戊 列表刷新 | `d7e0a1898b` + `87c0eb3505` | 刷新按已加载条数取回（limit=40 用例），不再缩回第一页 |

上屏：entry 经 `index-BEHkeKqw.js → index-Dm0s7C8D → index-B3LTK3US → index-biwlTvb5`，
每次均 `curl` 核对 9122 所服 entry 与构建一致。

## 二、没生效的（别当已完成）

1. **9122 未重启**：`0001fae47d` 的 Origin 收口不在线上。现行 pid 的代码 = `e31645e5aa`。
   后果有限（无 cookie 先在 401 死），但「跨站借已有 cookie 写」这档要重启才关。
2. **8092 未重启**：`472bea18` 的基址默认值与「不发明 live 键」是代码事实，进程仍载旧码，
   现网行为不变。
3. **本机 keepalive 仍跑 `Projects/sekoi-agent-os-l0-board/ops/keepalive.sh`**（旧分叉，无
   v4-serve / 无 bff / 无监督者语义）；canonical `l7-ops/ops/keepalive.sh` 要等机器级收敛
   命令执行才生效（见 `l7-ops/ops/KEEPALIVE-SUPERVISOR.md` §5）。
4. **构建产物含他道未提交改动**：`index-biwlTvb5.js` 里带并联车道未提交的 metrics 页面
   `title` 一行文案（`不做双源混算`，命中 `MetricsModulePage-Cu-5u6ah.js`），无行为变化。
   共享工作区里 build 即发布——build 前须查**整个 `web/src`** 是否干净。

## 三、需要拍板的（我已按可回退方式默认，未擅自扩面）

- **⑧ 8.1 字阶**：现唯一红灯 `components/ui/font-scale.test.ts` 乙条 382 > 292。方案 A 加
  `--font-size-0: 11px` 第 0 档 + 228 处换令牌，会把六档变七档、要改 `tokens.css` 与
  `UI-RUBRIC.md` 契约文字；代价一次全绿。未经拍板，本夜不动。
- **① 飞书 secret**：`~/.sekoi/feishu.env` 凭据自 11-22 未变，上游判 invalid；属凭据轮换，agent 不可代办。
- **9122 三族读侧**：`/api/ops/checkpoints|hooks` 匿名 200（当前均为空）。要不要会话？
  建议只点名三处敏感读，不一刀切所有 GET。
- **⑩ bff 写域**（`paused` 进 create 白名单、删除单独立格）属并联车道；本夜未碰。

## 四、想立刻验证时的最短路径（需要停机窗口，均会打断并联车道）

```sh
# 1) 激活 9122 写口 Origin 收口（~2s 不可用）
cd /Users/kevin_studio/Projects/l7-ops && bash ops/console.sh v4-serve stop && bash ops/console.sh v4-serve start
# 2) 验证：匿名带跨站 Origin 的写应 403 console.csrf_origin；不带的仍 401
curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: http://evil.example' http://127.0.0.1:9122/api/ops/doctor
curl -sS -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:9122/api/ops/doctor
# 3) 激活 8092 基址默认值（影响域读口回退路径）
cd /Users/kevin_studio/Projects/l7-ops && bash ops/console.sh bff stop && bash ops/console.sh bff start
```

## 五、本夜最后核过的读数

- `node scripts/check-scenario-evidence.mjs` → 46 条 Scenario / 0 冻结 / 0 无证据 / 0 基线过期。
- `node scripts/check-orphan-modules.mjs` → 表面 32 / 孤儿 7（冻结 7，与基线一致）。
- `npx tsc --noEmit -p tsconfig.app.json` → 0。
- `npx vitest run src` → 1 failed（字阶乙条，既有）/ ~4927 passed。
- bff `bash scripts/check-python-tests.sh` → failed 0 / 3309 passed（`472bea18` 后）。
- l7-ops `uv run --no-project --with pytest python -m pytest ops/tests -q` → 102 passed。
