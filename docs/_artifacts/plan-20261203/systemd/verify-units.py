#!/usr/bin/env python3
"""verify-units.py — systemd 单元模板校验闸（纯标准库，无第三方依赖）。

扫描本目录 *.service / *.timer，任一问题非 0 退出。条款：
  a)  directives 行（非注释）出现 /opt/homebrew、/Users/、~/ 硬编码
     —— 文件头注释按任务要求逐行记录来源 plist 原文，原文必含 mac 路径，
        故 a 只判生效行（# 开头整行与行内首个 # 之后不计），此为有意的口径，README 亦记。
  b)  Restart=always 但缺 RestartSec=
  c)  缺 [Install] 段的 WantedBy=
  d)  WorkingDirectory= 缺失或相对（以 / 或 __ 开头的占位视为绝对占位；
     oneshot 缺省仅在 --allow-no-workdir 时放行并打印名单）
  e)  EnvironmentFile= 路径不在 env-manifest.txt
  f)  .timer 缺 OnCalendar= 或 Persistent=
  g)  .service 的 ExecStart= 为空或不存在
  h)  （仅 macOS）源 plist 的每个非 HOME/PATH env 键都在同名模板里出现为 KEY=
  i)  模板里的每个 __PLACEHOLDER__ 都在 README 的占位符表里有取值说明
  h)  有 ~/Library/LaunchAgents（macOS）时：每个 seakoi plist 必须有同名模板，
      且 plist EnvironmentVariables 里除 HOME/PATH 外的每个键都要出现在模板里；
      无 plist 的机器（目标 Linux）跳过并打印一行，不让本条款在那边误报。
成功打印 units=N services=N timers=N problems=0 与逐条 unit -> verdict。
"""
import argparse
import os
import plistlib
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HARDCODED = ("/opt/homebrew", "/Users/", "~/")


def unit_files():
    return sorted(
        f for f in os.listdir(HERE)
        if f.endswith(".service") or f.endswith(".timer")
    )


def directives(path):
    """[(lineno, key_or_None, value, raw)]，跳过整行注释与空行；剥行内注释。"""
    out = []
    with open(path, encoding="utf-8") as fh:
        for n, raw in enumerate(fh, 1):
            s = raw.strip()
            if not s or s.startswith("#"):
                continue
            # systemd 值内 # 仅在行首或空白后才成注释；简单按 " #" 切
            cut = re.split(r"(?<!\\)#", s, maxsplit=1)
            s = cut[0].rstrip()
            if not s:
                continue
            if "=" in s:
                k, v = s.split("=", 1)
                out.append((n, k.strip(), v.strip(), raw.rstrip("\n")))
            else:
                out.append((n, None, s, raw.rstrip("\n")))  # section header 等
    return out

def manifest_paths():
    p = os.path.join(HERE, "env-manifest.txt")
    paths = set()
    if not os.path.exists(p):
        return paths
    with open(p, encoding="utf-8") as fh:
        for raw in fh:
            s = raw.strip()
            if not s or s.startswith("#"):
                continue
            paths.add(s.split("::", 1)[0].strip())
    return paths


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--allow-no-workdir", action="store_true",
                    help="oneshot 单元允许缺 WorkingDirectory（打印放行名单）")
    args = ap.parse_args()

    files = unit_files()
    if not files:
        print("no unit files found", file=sys.stderr)
        return 2
    man = manifest_paths()
    problems = []          # (unit, text)
    waived_workdir = []    # oneshot 缺 workdir 放行名单
    n_svc = n_tm = 0

    for name in files:
        path = os.path.join(HERE, name)
        ds = directives(path)
        is_timer = name.endswith(".timer")
        is_service = name.endswith(".service")
        n_tm += is_timer
        n_svc += is_service

        keys = {}   # key -> [values]
        unit_type = "simple" if is_service else None
        for lineno, k, v, raw in ds:
            if k is None and v.startswith("["):
                continue
            if k is None:
                problems.append((name, f"L{lineno}: 非注释行无法解析: {raw!r}"))
                continue
            keys.setdefault(k, []).append((lineno, v))
            if k == "Type":
                unit_type = v
            # a) 硬编码（生效行：v 为 directives() 已剥注释后的值）
            for bad in HARDCODED:
                if bad in v:
                    problems.append(
                        (name, f"a) L{lineno}: 硬编码 {bad!r}: {k}={v}"))
            # e) EnvironmentFile ∈ manifest
            if k == "EnvironmentFile":
                fp = v.lstrip("-")  # systemd 的 -前缀=可缺省，仍要求在 manifest
                if fp not in man:
                    problems.append(
                        (name, f"e) L{lineno}: EnvironmentFile 不在 env-manifest.txt: {fp}"))

        # b) Restart=always 需 RestartSec
        restarts = [v for _, v in keys.get("Restart", [])]
        if any(r == "always" for r in restarts) and "RestartSec" not in keys:
            problems.append((name, "b) Restart=always 但缺 RestartSec="))

        # c) [Install] WantedBy=
        install = keys.get("WantedBy", [])
        if not install:
            problems.append((name, "c) 缺 [Install] WantedBy="))

        # d) WorkingDirectory
        if is_service:
            wd = keys.get("WorkingDirectory", [])
            vals = [v for _, v in wd]
            if not vals:
                if unit_type == "oneshot" and args.allow_no_workdir:
                    waived_workdir.append(name)
                else:
                    problems.append((name, "d) 缺 WorkingDirectory="))
            for _, v in wd:
                if not (v.startswith("/") or v.startswith("__")):
                    problems.append(
                        (name, f"d) WorkingDirectory 非绝对/非占位: {v}"))

        # f) timer 条款
        if is_timer:
            if "OnCalendar" not in keys:
                problems.append((name, "f) .timer 缺 OnCalendar="))
            if "Persistent" not in keys:
                problems.append((name, "f) .timer 缺 Persistent="))

        # g) ExecStart 非空
        if is_service:
            es = keys.get("ExecStart", [])
            if not es or all(not v for _, v in es):
                problems.append((name, "g) ExecStart= 缺失或为空"))

    # h) 与源 launchd 对账（仅在有 plist 的 macOS 上生效；目标机无 plist 则跳过）
    #    每个在册 cn/com.seakoi.*.plist 必须有同名模板，且其 EnvironmentVariables
    #    里除 HOME/PATH 外的每个键都要在模板里出现为 KEY= ——
    #    这是 3s 首屏修复踩过的坑：runtime 的 HERMES_METRICS_BASE 只在 plist 里，
    #    模板不同步则上 Linux 后同一处静默退化。
    agents = os.path.expanduser("~/Library/LaunchAgents")
    plists = sorted(
        f for f in os.listdir(agents)
        if f.endswith(".plist") and ("seakoi." in f)
    ) if os.path.isdir(agents) else []
    if not plists:
        print("h) host 无 plist，跳过 launchd↔模板对账")
    for pf in plists:
        label = pf[: -len(".plist")]
        tpl = [f for f in files if f.startswith(label + ".")]
        if not tpl:
            problems.append((label, f"h) 有 plist 无 systemd 模板: {pf}"))
            continue
        text = open(os.path.join(HERE, tpl[0]), encoding="utf-8").read()
        with open(os.path.join(agents, pf), "rb") as fh:
            envs = (plistlib.load(fh).get("EnvironmentVariables") or {})
        for key in envs:
            if key in ("HOME", "PATH"):
                continue
            if f"{key}=" not in text:
                problems.append(
                    (tpl[0], f"h) 源 plist env {key} 未进模板（{label}）"))

    # i) 占位符必须在上机说明里有映射
    #    模板里每个 __X__ 都要能在 README 的占位符表里查到取值命令，
    #    否则上机的人只能猜路径（3s 修复那次就是漏了一个环境键，同理）。
    tokens = set()
    for name in files:
        text = open(os.path.join(HERE, name), encoding="utf-8").read()
        tokens |= set(re.findall(r"__[A-Z0-9_]+__", text))
    readme = os.path.join(HERE, "README.md")
    if tokens and not os.path.exists(readme):
        problems.append(("README.md", "i) 有占位符但没有 README.md 说明"))
    elif tokens:
        doc = open(readme, encoding="utf-8").read()
        for tok in sorted(tokens):
            if tok not in doc:
                problems.append(
                    ("README.md", f"i) 占位符 {tok} 未在 README 给出取值说明"))

    for name in files:
        mine = [t for (u, t) in problems if u == name]
        print(f"{name} -> {'FAIL ' + '; '.join(mine) if mine else 'ok'}")
    for unit, t in problems:
        if unit not in files:
            print(f"{unit} -> FAIL {t}")
    if waived_workdir:
        print("waived(oneshot 缺 WorkingDirectory, --allow-no-workdir): "
              + ", ".join(waived_workdir))
    print(f"units={len(files)} services={n_svc} timers={n_tm} problems={len(problems)}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
