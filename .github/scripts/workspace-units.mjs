// Which `pnpm run <script>` invocations one workspace contributes to CI.
//
// A package that declares `check:*` sub-scripts splits its checks into one unit
// per sub-script, so each gets its own line in the log. Two packages also
// declare a plain `check`, and they need opposite treatment:
//
//   apps/desktop  `check` only calls its own sub-scripts. Running both would do
//                 the work twice, so the sub-scripts are the units.
//   web           `check` is typecheck + vitest + eslint, and the `check:*`
//                 guards are narrow additions beside it. Running only the
//                 sub-scripts drops the typecheck, the tests and the lint.
//
// That second case was live from 2026-12-01 to 2026-12-04: adding the first
// guard (`check:test-helpers`) silently removed the console's typecheck, vitest
// run and eslint from CI without any workflow changing. So the rule is not
// "sub-scripts replace check", and not "always run check" either (desktop would
// double). A `check` counts as an aggregate when every command it can reach is
// also reachable from the sub-scripts: then it adds no work and is skipped.
// Otherwise it is a unit of its own, beside the sub-scripts.
/**
 * The commands a script finally runs, following `pnpm run <script>` / `npm run
 * <script>` steps into the package's other scripts. A segment that is anything
 * else (a binary, a flag-only call, an unknown script) is a leaf as written.
 * @param {string} body
 * @param {Record<string, string>} scripts
 * @param {Set<string>} [seen]
 * @returns {Set<string>}
 */
export function reachableCommands(body, scripts, seen = new Set()) {
  /** @type {Set<string>} */
  const leaves = new Set()
  for (const raw of String(body).split('&&')) {
    const segment = raw.trim()
    if (!segment) continue
    const call = /^(?:pnpm|npm)\s+run\s+([\w:.-]+)(?:\s+(.*))?$/.exec(segment)
    const target = call && scripts[call[1]]
    if (call && target !== undefined && !seen.has(call[1])) {
      seen.add(call[1])
      for (const leaf of reachableCommands(target, scripts, seen)) leaves.add(leaf)
      continue
    }
    leaves.add(segment)
  }
  return leaves
}
/**
 * @param {string} location workspace path relative to the repo root
 * @param {Record<string, string>} [scripts]
 * @returns {{pkg: string, script: string}[]}
 */
export function unitsForPackage(location, scripts = {}) {
  const subs = Object.keys(scripts).filter((s) => /^check:.+$/.test(s))
  /** @type {{pkg: string, script: string}[]} */
  const units = subs.map((script) => ({ pkg: location, script }))
  if (scripts.check) {
    const fromSubs = new Set()
    for (const sub of subs) for (const leaf of reachableCommands(scripts[sub], scripts)) fromSubs.add(leaf)
    const fromCheck = reachableCommands(scripts.check, scripts)
    const aggregate = [...fromCheck].every((leaf) => fromSubs.has(leaf))
    if (!aggregate) units.push({ pkg: location, script: 'check' })
  }
  return units
}
