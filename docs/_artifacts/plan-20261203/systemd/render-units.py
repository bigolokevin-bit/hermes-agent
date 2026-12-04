#!/usr/bin/env python3
"""render-units.py — 把本目录的 systemd 模板渲染成目标机可安装的 unit。

模板里只有占位符（`__HOME__` 等），每个 unit 的 `__APP_DIR__` 指向不同仓：
本脚本内置这张归属表（来自对模板 ExecStart/WorkingDirectory 的实测），
渲染后逐条自检：不残留 `__X__`、ExecStart 指向的脚本在 --root 渲染视图里可解析、
EnvironmentFile 不在 --root 下时打印警告（env 文件通常要先由部署者从源机搬到目标机）。

用法：
  python3 render-units.py --home /root --root /root/seakoi --out /tmp/units
  python3 render-units.py --help   # 其余默认值见下
"""

from __future__ import annotations

import argparse
import os
import re
import sys

# unit 名（去掉 .service/.timer）→ 仓目录名；"__HOME__" 表示不落在任何仓里。
APP_DIR_OF_UNIT = {
    "cn.seakoi.channel-pump": "sekoi-agent-os-l0-board",
    "cn.seakoi.keepalive": "sekoi-agent-os-l0-board",
    "cn.seakoi.runtime-8103": "sekoi-agent-os-l0-board",
    "cn.seakoi.dispatch-worker": "sekoi-agent-os-l0-board",
    "cn.seakoi.console-bff": "bff-v4-serve",
    "cn.seakoi.domain-8101": "bff-v4-serve",
    "cn.seakoi.task-dispatch": "bff-v4-serve",
    "cn.seakoi.v4-serve": "l7-ops",
    "cn.seakoi.skill-proposals": "l2-dataplane",
    "com.seakoi.audit-checkpoint": "sekoi-agent-os",
    "cn.seakoi.hermes-dashboard": "__HOME__",
    "cn.seakoi.console-beat": "__HOME__",
}

PLACEHOLDER_RE = re.compile(r"__[A-Z][A-Z0-9_]*__")
EXEC_LINE_RE = re.compile(r"^ExecStart=\s*(?:[-+@!]*)(\S+)", re.M)


def unit_key(filename: str) -> str:
    for suffix in (".service", ".timer"):
        if filename.endswith(suffix):
            return filename[: -len(suffix)]
    return filename


def app_dir_for(key: str, home: str, root: str) -> str:
    repo = APP_DIR_OF_UNIT.get(key)
    if repo is None:
        raise SystemExit(f"render-units: 未知 unit '{key}'，请先把它加进 APP_DIR_OF_UNIT")
    if repo == "__HOME__":
        return home
    return os.path.join(root, repo)


def render(text: str, values: dict[str, str]) -> str:
    for name, value in values.items():
        text = text.replace(f"__{name}__", value)
    return text


def main() -> int:
    ap = argparse.ArgumentParser(description="渲染 systemd 单元模板")
    ap.add_argument("--src", default=os.path.dirname(os.path.abspath(__file__)))
    ap.add_argument("--out", required=True)
    ap.add_argument("--home", default="/root")
    ap.add_argument("--root", default="/root/sekoi")
    ap.add_argument("--python", dest="python_bin", default="/usr/bin/python3")
    ap.add_argument("--uv", dest="uv_bin", default="/root/.local/bin/uv")
    ap.add_argument("--uvx", dest="uvx_bin", default="/root/.local/bin/uvx")
    ap.add_argument("--web-dist", default=None, help="默认 <root>/hermes-agent/hermes_cli/web_dist")
    args = ap.parse_args()

    home = args.home.rstrip("/") or "/"
    root = args.root.rstrip("/")
    web_dist = args.web_dist or os.path.join(root, "hermes-agent", "hermes_cli", "web_dist")
    os.makedirs(args.out, exist_ok=True)

    units = sorted(f for f in os.listdir(args.src) if f.endswith((".service", ".timer")))
    if not units:
        print(f"render-units: {args.src} 下没有 unit 文件", file=sys.stderr)
        return 1

    problems: list[str] = []
    warnings: list[str] = []
    for filename in units:
        key = unit_key(filename)
        values = {
            "HOME": home,
            "APP_DIR": app_dir_for(key, home, root),
            "PYTHON_BIN": args.python_bin,
            "UV_BIN": args.uv_bin,
            "UVX_BIN": args.uvx_bin,
            "WEB_DIST_DIR": web_dist,
        }
        raw = open(os.path.join(args.src, filename), encoding="utf-8").read()
        text = render(raw, values)

        left = sorted(set(PLACEHOLDER_RE.findall(text)))
        if left:
            problems.append(f"{filename}: 渲染后仍残留占位符 {left}")

        for exec_path in EXEC_LINE_RE.findall(text):
            if not exec_path.startswith("/"):
                continue  # 解释器走 PATH 的写法（如 /bin/bash 已绝对；非绝对留给 systemd）
            if exec_path.startswith(("/bin/", "/usr/bin/", "/usr/sbin/", home + "/.local/")):
                continue
            if not os.path.exists(exec_path):
                warnings.append(f"{filename}: ExecStart 目标在源机不存在 {exec_path}（目标机需存在）")

        for line in text.splitlines():
            if line.startswith("EnvironmentFile="):
                path = line.split("=", 1)[1].lstrip("-")
                if not os.path.exists(path):
                    warnings.append(f"{filename}: EnvironmentFile 缺失 {path}（先把 env 文件搬过去）")

        with open(os.path.join(args.out, filename), "w", encoding="utf-8") as fh:
            fh.write(text)
        print(f"{filename} -> app_dir={values['APP_DIR']}")

    for warning in warnings:
        print(f"WARN {warning}")
    for problem in problems:
        print(f"FAIL {problem}")
    print(f"rendered={len(units)} problems={len(problems)} warnings={len(warnings)}")
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())