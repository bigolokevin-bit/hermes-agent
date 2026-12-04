#!/bin/sh
# 上机前一次性体检（只读，不写盘、不改配置、不需要 sudo）。
# 由来：README §6「未取事实」列了 8 条要人上机现查的东西，靠手抄容易漏项；
# 让目标机跑这一条，把输出整段贴回来即可（脚本不读 env 文件内容，只报存在性）。
set -u

say() { printf '%s\n' "$*"; }
kv() { printf '%-22s %s\n' "$1" "$2"; }

say "== host =="
kv kernel "$(uname -srm 2>/dev/null || echo unknown)"
if command -v lsb_release >/dev/null 2>&1; then
  kv distro "$(lsb_release -ds 2>/dev/null)"
elif [ -r /etc/os-release ]; then
  kv distro "$(. /etc/os-release && printf '%s %s' "${NAME:-}" "${VERSION_ID:-}")"
else
  kv distro "unknown"
fi
kv systemd "$( [ -d /run/systemd/system ] && echo yes || echo no )"

say ""
say "== cpu / mem / disk =="
if command -v nproc >/dev/null 2>&1; then
  kv cpu_cores "$(nproc)"
elif command -v lscpu >/dev/null 2>&1; then
  kv cpu_cores "$(lscpu | awk '/^CPU\(s\):/{print $2; exit}')"
fi
if command -v free >/dev/null 2>&1; then
  kv mem_total "$(free -h | awk '/^Mem:/{print $2}')"
  kv mem_avail "$(free -h | awk '/^Mem:/{print $7}')"
  kv swap_total "$(free -h | awk '/^Swap:/{print $2}')"
elif command -v sysctl >/dev/null 2>&1; then
  kv mem_total "$(sysctl -n hw.memsize 2>/dev/null | awk '{printf "%.0fGi", $1/1073741824}')"
fi
if command -v df >/dev/null 2>&1; then
  kv disk_root "$(df -h / | awk 'NR==2{printf "%s avail %s (%s)", $4, $2, $5}')"
  if [ -d /home ] && ! df /home 2>/dev/null | sed -n '2p' | grep -q auto_home; then
    kv disk_home "$(df -h /home | awk 'NR==2{printf "%s avail %s (%s)", $4, $2, $5}')"
  fi
fi

say ""
say "== toolchain =="
for bin in uv uvx python3 python3.9 python3.14 node pnpm npm sqlite3 docker; do
  if command -v "$bin" >/dev/null 2>&1; then
    kv "$bin" "$(command -v "$bin")"
  else
    kv "$bin" "MISSING"
  fi
done
command -v python3 >/dev/null 2>&1 && kv python3_version "$(python3 -V 2>&1)"
command -v docker >/dev/null 2>&1 && kv docker_containers "$(docker ps -aq 2>/dev/null | wc -l | tr -d ' ')"

say ""
say "== ports in use (8101 8103 8092 8104 8642 9122 7860 54458) =="
if command -v ss >/dev/null 2>&1; then
  for p in 8101 8103 8092 8104 8642 9122 7860 54458; do
    line="$(ss -ltn 2>/dev/null | awk -v p=":$p" '$4 ~ p"$" {print $4; exit}')"
    kv "port $p" "$( [ -n "$line" ] && echo "IN USE ($line)" || echo free )"
  done
elif command -v lsof >/dev/null 2>&1; then
  for p in 8101 8103 8092 8104 8642 9122 7860 54458; do
    if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then
      kv "port $p" "IN USE"
    else
      kv "port $p" free
    fi
  done
else
  say "ss/lsof 都不可用：请手动确认 8101/8103/8092/8104/8642/9122/7860/54458"
fi

say ""
say "== env files (存在性 only) =="
for f in "$HOME/.sekoi/domain.env" "$HOME/.sekoi/sekoi.env" "$HOME/.seakoi/sekoi.env" \
         "$HOME/.seakoi/feishu.env" "$HOME/.seakoi/hermes.env" "$HOME/.hermes/dashboard.token"; do
  if [ -r "$f" ]; then
    kv "$(basename "$f")" "present ($(wc -c <"$f" | tr -d ' ') bytes)"
  else
    kv "$(basename "$f")" "MISSING ($f)"
  fi
done

say ""
say "== env syntax (只报计数，不打印内容) =="
# README §6.4：systemd EnvironmentFile 不解析 shell 语法。这里只数 export / $( 的条数，
# 0 条=可直接当 EnvironmentFile 用；>0 条=上机前要先规整成 KEY=VALUE。
for f in "$HOME/.sekoi/domain.env" "$HOME/.sekoi/sekoi.env" "$HOME/.seakoi/sekoi.env" \
         "$HOME/.seakoi/feishu.env" "$HOME/.seakoi/hermes.env"; do
  [ -r "$f" ] || continue
  n_export=$(grep -c '^[[:space:]]*export[[:space:]]' "$f" 2>/dev/null || true)
  n_subst=$(grep -c '\$(' "$f" 2>/dev/null || true)
  kv "$(basename "$f")" "export=${n_export:-0} cmdsubst=${n_subst:-0}"
done

say ""
say "== beat script (README §6.6) =="
beat="$HOME/.seakoi/console-beat.sh"   # 注意 seakoi（带 a）；sekoi/ 下没有这份脚本
if [ -r "$beat" ]; then
  kv console-beat.sh "present ($(wc -c <"$beat" | tr -d ' ') bytes, shebang: $(head -n 1 "$beat"))"
  kv "  mac-only refs" "Library=$(grep -c '/Users/' "$beat" 2>/dev/null || true) homebrew=$(grep -c 'homebrew' "$beat" 2>/dev/null || true)"
else
  kv console-beat.sh "MISSING ($beat)"
fi

say ""
say "== tailscale origin (README §6.7) =="
for f in "$HOME/.seakoi/sekoi.env" "$HOME/.sekoi/domain.env"; do
  [ -r "$f" ] || continue
  n_ip=$(grep -c '100\.117\.184\.117' "$f" 2>/dev/null || true)
  kv "$(basename "$f")" "tailnet_ip_hits=${n_ip:-0}"
done
say "  (0 表示该 IP 不在这两份 env 里；上机时到 SEAKOI_ALLOWED_ORIGINS 的实际来源或反代配置里核)"

say ""
say "== done =="
say "把以上整段贴回即可；本脚本未读取任何 env 内容，也未改动系统。"
exit 0