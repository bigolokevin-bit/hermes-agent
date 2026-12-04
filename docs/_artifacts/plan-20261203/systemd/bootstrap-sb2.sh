#!/usr/bin/env bash
# SB2 自举：前端构建 + systemd 渲染。在 SB2 上以 root 跑，nohup 后台执行：
#   ssh root@100.86.78.124 'cat > /root/bootstrap.sh' < bootstrap-sb2.sh
#   ssh root@100.86.78.124 'nohup bash /root/bootstrap.sh > /root/bootstrap.log 2>&1 &'
# 幂等：已装好的步骤会跳过。日志末行 DONE 表示全部成功。
set -u
export PATH=/root/.local/bin:$PATH
ROOT=/root/seakoi
NODE26=/opt/node26
step() { echo; echo "===== $* ====="; }

step "1/4 node 版本"
cd "$ROOT/hermes-agent" || { echo "FATAL 没有 $ROOT/hermes-agent"; exit 1; }
node -v
NEED26=$(node -p 'const e=require("./package.json").engines||{}; (e.node||"").includes("26")?"yes":"no"' 2>/dev/null)
echo "engines.node 要求 26: $NEED26"

step "2/4 装依赖"
if [ "$NEED26" = "yes" ] && [ ! -x "$NODE26/bin/node" ]; then
  echo "装 Node 26 到 $NODE26"
  curl -fsSL https://nodejs.org/dist/latest-v26.x/SHASUMS256.txt -o /tmp/n26.sha || echo "WARN 取 SHASUMS 失败"
  VER=$(awk '/linux-x64.tar.xz/{print $2; exit}' /tmp/n26.sha 2>/dev/null | sed 's/^node-//; s/-linux-x64.tar.xz$//')
  echo "远端 latest v26 = ${VER:-unknown}"
  if [ -n "${VER:-}" ]; then
    curl -fsSL "https://nodejs.org/dist/$VER/node-$VER-linux-x64.tar.xz" -o /tmp/node26.txz && \
    mkdir -p "$NODE26" && tar xJf /tmp/node26.txz -C "$NODE26" --strip-components=1 && rm -f /tmp/node26.txz
  fi
fi
if [ -x "$NODE26/bin/node" ]; then export PATH="$NODE26/bin:$PATH"; echo "node -> $(node -v)"; fi

if command -v pnpm >/dev/null; then
  echo "pnpm $(pnpm -v) 就绪"
else
  npm i -g pnpm@latest && echo "pnpm $(pnpm -v) 已装"
fi

# 有 Node 26 就严格装；否则绕过 engine 门（不改仓内文件）
if [ -x "$NODE26/bin/node" ]; then
  pnpm install --frozen-lockfile
else
  pnpm install --frozen-lockfile --config.engine-strict=false
fi || { echo "FATAL pnpm install 失败"; exit 1; }

step "3/4 构建前端"
pnpm --filter web exec vite build || { echo "FATAL vite build 失败"; exit 1; }
ls -l hermes_cli/web_dist/index.html || { echo "FATAL 没有 web_dist/index.html"; exit 1; }
ls hermes_cli/web_dist/assets/index-*.js | head -2

step "4/4 渲染 systemd 单元"
python3 "$ROOT/hermes-agent/docs/_artifacts/plan-20261203/systemd/render-units.py" \
  --home /root --root "$ROOT" \
  --python /usr/bin/python3 \
  --uv /root/.local/bin/uv --uvx /root/.local/bin/uvx \
  --web-dist "$ROOT/hermes-agent/hermes_cli/web_dist" \
  --out /tmp/units || { echo "FATAL render-units 失败"; exit 1; }
ls /tmp/units | wc -l

echo
echo "DONE"