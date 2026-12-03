# assert-375 骨架闸的具名诚实终态例外（2026-12-04 01:4x）

## 问题
`#/sessions` 未绑定员工时，页面是**设计好的诚实终态**（`SessionsList`：读取失败 + 缺少员工编号 + 重试），
`main` 文本 26 字符 < `SKELETON_MIN_MAIN=30`，旧闸判 `NOT_MEASURED`，与真正没渲染的骨架空页无法区分。
`web/src/App.tsx` 的 SE-02 注释写明「壳不猜范围」，这是正确行为，不该被闸判成未测量。

## 改法（窄口径）
- 只在骨架阈值以下采样一次：可见且 `innerText >= 12` 的 `[data-testid$="-error"]` / `[data-testid$="-empty"]`。
- 命中 ⇒ `honestState={tid,textLen,text,retry}` 入行，跳到同一条逐元素判据；未命中 ⇒ 仍旧 `NOT_MEASURED`。
- 自检反证钩子：`ASSERT375_NO_HONEST=1` 关闭例外（同一份脚本、同一张脸，可对照）。
- `skeletonGate` 判据自述同步写明例外与阈值。

## 取证（ON/OFF 对照，同一构建、同一登录态、同一条 URL）
脸：`http://127.0.0.1:9122`（entry 为当夜构建），`--auth-state` 已注入，`--only-routes='#/sessions'`。

| 腿 | 命令尾 | verdict | mainTextLen | honestState | viol(out/in) | pngH | elements |
| --- | --- | --- | ---: | --- | --- | ---: | ---: |
| OFF | `ASSERT375_NO_HONEST=1` | NOT_MEASURED | 26 | null | 0 / 0 | 812 | 146 |
| ON | （默认） | PASS | 26 | `se2-sessions-error`, textLen 24, retry=true | 0 / 0 | 812 | 146 |

OFF 的 `navError` = `skeleton-below-threshold: mainTextLen=26<30 …`；ON 的 `navError=null` 且 `contentFit=true`。
即：例外只把「有具名诚实终态的面」从 NM 提到正常判据，没有放宽骨架阈值，也没有让空页转绿。

原始产物（当夜临时目录，含 png 与 summary）：
`/private/var/folders/2b/bnpsyz450pn98w375q_803yw0000gn/T/opencode/assert375-honest-{on,off}/`

## 边界
- 仍只认 `-error` / `-empty` 后缀的具名块；无 testid 的空白页、纯骨架首屏不受影响。
- `ASSERT375_NO_HONEST=1` 是反证钩子，不用于常规绿跑。
