#!/bin/bash
# SB2 发布 / 回退脚本（发版演练用，幂等，可中断后重跑）
#
#   release-sb2.sh snapshot               记录当前版本清单（SHA / entry / 单元 / 端口）
#   release-sb2.sh build [--sha SHA]      在临时目录构建候选前端，不动线上 web_dist
#   release-sb2.sh deploy [--sha SHA]     构建 → 原子换入 → 重启 → 探针；失败自动回退
#   release-sb2.sh rollback               回到上一次 deploy 前的 web_dist 与 SHA
#   release-sb2.sh status                 只读：线上 SHA / entry / 探针
#
# 关键纪律：
#   * 线上 web_dist 永不直接重建 —— 一律先建到 $CAND，成功后才 mv 换入。
#     构建失败时线上入口保持原样（这就是本脚本存在的理由：vite 的
#     emptyOutDir 会在构建一开始清空目标目录，直接重建等于拿线上做赌注）。
#   * 每次 deploy 前把当前 web_dist 与 SHA 记进 $STATE，rollback 只认这一份。
#   * live-only 资产（systemd drop-in / 手写单元 / env / token / frpc）不在 git 里，
#     清单见 RELEASE-ROLLBACK.md，本脚本只校验它们存在，不覆盖。
set -u

ROOT=/root/seakoi
REPO=$ROOT/hermes-agent
DIST=$REPO/hermes_cli/web_dist
RELEASE=/root/release
CAND=$RELEASE/candidate
STATE=$RELEASE/state.env
LOGD=$RELEASE/logs
NODE_BIN=/opt/node26/bin
PNPM_BIN=/root/.local/bin

mkdir -p "$RELEASE" "$LOGD"
export PATH="$NODE_BIN:$PNPM_BIN:/usr/local/bin:/usr/bin:/bin"

ts() { date +%Y%m%d-%H%M%S; }
say() { printf '[release] %s\n' "$*"; }
die() { printf '[release] FAIL %s\n' "$*" >&2; exit 1; }

entry_of() { ls "$DIST"/assets/index-*.js 2>/dev/null | head -1 | xargs -n1 basename 2>/dev/null; }

probe() {
  local code entry
  code=$(curl -s -o /dev/null -w '%{http_code}' -m 8 http://127.0.0.1:9122/ 2>/dev/null)
  entry=$(curl -s -m 8 http://127.0.0.1:9122/ 2>/dev/null | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1)
  printf 'http=%s served_entry=%s\n' "${code:-000}" "${entry:-none}"
}

load_state() { [ -f "$STATE" ] && . "$STATE"; }

cmd_snapshot() {
  say "snapshot -> $RELEASE/manifest-$(ts).txt"
  local out="$RELEASE/manifest-$(ts).txt"
  {
    echo "# SB2 release manifest $(date -Is)"
    for d in hermes-agent bff-v4-serve l7-ops l0-board; do
      printf '%s HEAD=%s branch=%s\n' "$d" \
        "$(git -C "$ROOT/$d" rev-parse --short=10 HEAD 2>/dev/null)" \
        "$(git -C "$ROOT/$d" rev-parse --abbrev-ref HEAD 2>/dev/null)"
    done
    echo "entry=$(entry_of)"
    echo "--- units"
    systemctl list-unit-files 'cn.seakoi.*' 'com.sekoi.*' --no-legend 2>/dev/null | awk '{print $1, $2}'
    echo "--- active"
    for u in bisheng console-bff domain-8101 gateway hermes-dashboard runtime-8103 task-dispatch v4-serve; do
      printf '%s=%s ' "$u" "$(systemctl is-active "cn.seakoi.$u" 2>/dev/null)"
    done; echo
    echo "--- live-only (must survive redeploy)"
    ls /etc/systemd/system/cn.seakoi.*.service.d/*.conf 2>/dev/null
    ls /etc/systemd/system/cn.seakoi.gateway.service /etc/systemd/system/cn.seakoi.bisheng.service 2>/dev/null
    ls /root/.sekoi/domain.env /root/.sekoi/feishu.env /root/.seakoi/sekoi.env \
       /root/.seakoi/hermes.env /root/.seakoi/c1.env /root/.seakoi/hermes-dashboard.token \
       /root/.sekoi/dashboard-run.sh /etc/frp/frpc.toml 2>/dev/null
    echo "--- probe"
    probe
  } | tee "$out"
}

cmd_build() {
  local sha="${1:-}"
  [ -n "$sha" ] && { say "reset $REPO -> $sha"; git -C "$REPO" reset --hard "$sha" >/dev/null || die "reset $sha"; }
  say "build candidate -> $CAND"
  rm -rf "$CAND"
  ( cd "$REPO" && pnpm --filter web exec vite build --outDir "$CAND" --emptyOutDir ) >"$LOGD/build-$(ts).log" 2>&1 \
    || { say "BUILD FAILED（线上 web_dist 未动）"; tail -15 "$LOGD/build-$(ts).log"; return 1; }
  [ -f "$CAND/index.html" ] || die "candidate 无 index.html"
  ls "$CAND"/assets/index-*.js >/dev/null 2>&1 || die "candidate 无 entry js"
  say "build ok entry=$(ls "$CAND"/assets/index-*.js | head -1 | xargs -n1 basename)"
}

cmd_deploy() {
  local sha="${1:-}" prev_entry prev_sha
  prev_entry=$(entry_of)
  prev_sha=$(git -C "$REPO" rev-parse --short=10 HEAD)
  cmd_build "$sha" || return 1
  # 记录可回退状态（只认这一份）
  {
    echo "PREV_SHA=$prev_sha"
    echo "PREV_ENTRY=$prev_entry"
    echo "PREV_DIST=$DIST.prev"
    echo "DEPLOYED_AT=$(date -Is)"
  } > "$STATE"
  rm -rf "$DIST.prev"
  say "swap: 线上 web_dist -> web_dist.prev，候选 -> web_dist"
  mv "$DIST" "$DIST.prev" || die "移动线上 dist 失败"
  mv "$CAND" "$DIST" || { mv "$DIST.prev" "$DIST"; die "换入候选失败，已还原"; }
  systemctl restart cn.seakoi.hermes-dashboard || true
  sleep 4
  local p; p=$(probe)
  say "probe: $p"
  if ! printf '%s' "$p" | grep -q 'http=200' || ! printf '%s' "$p" | grep -q "$(entry_of)"; then
    say "探针未过，自动回退"
    cmd_rollback
    return 1
  fi
  say "DEPLOY OK prev=$prev_sha($prev_entry) now=$(git -C "$REPO" rev-parse --short=10 HEAD)($(entry_of))"
}

cmd_rollback() {
  load_state
  [ -n "${PREV_DIST:-}" ] && [ -d "$PREV_DIST" ] || die "没有可回退的 web_dist.prev（未 deploy 过或已被清理）"
  say "rollback: 还原 web_dist.prev，SHA -> ${PREV_SHA:-?}"
  rm -rf "$DIST.broken.$(ts)"
  mv "$DIST" "$DIST.broken.$(ts)" 2>/dev/null || true
  mv "$PREV_DIST" "$DIST" || die "还原 web_dist 失败"
  [ -n "${PREV_SHA:-}" ] && git -C "$REPO" reset --hard "$PREV_SHA" >/dev/null 2>&1 || true
  systemctl restart cn.seakoi.hermes-dashboard || true
  sleep 4
  say "probe after rollback: $(probe)"
  say "ROLLBACK DONE entry=$(entry_of)"
}

cmd_status() {
  say "repo HEAD=$(git -C "$REPO" rev-parse --short=10 HEAD) branch=$(git -C "$REPO" rev-parse --abbrev-ref HEAD)"
  say "disk entry=$(entry_of)"
  say "probe $(probe)"
  load_state; say "last deploy prev=${PREV_SHA:-none}(${PREV_ENTRY:-none}) at ${DEPLOYED_AT:-none}"
}

case "${1:-}" in
  snapshot) cmd_snapshot ;;
  build)    shift; cmd_build "${2:-}" ;;
  deploy)   shift; cmd_deploy "${2:-}" ;;
  rollback) cmd_rollback ;;
  status)   cmd_status ;;
  *) echo "usage: $0 {snapshot|build [--sha SHA]|deploy [--sha SHA]|rollback|status}"; exit 2 ;;
esac
