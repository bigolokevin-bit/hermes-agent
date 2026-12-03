// The rule that decides which `check` scripts CI runs, pinned by example.
//
// The case that matters: a package with both `check` and `check:*` sub-scripts.
// From 2026-12-01 to 2026-12-04 the rule kept only the sub-scripts, so `web`'s
// own typecheck + vitest + eslint left CI without a workflow edit, while
// `apps/desktop` (whose `check` only calls its sub-scripts) does need that.
import { describe, expect, it } from 'vitest'

import { reachableCommands, unitsForPackage } from '../.github/scripts/workspace-units.mjs'

describe('reachableCommands', () => {
  it('follows pnpm run steps into the scripts they name', () => {
    const scripts = {
      check: 'pnpm run check:lint && pnpm run test:ui',
      'check:lint': 'pnpm run typecheck && pnpm run lint',
      typecheck: 'tsc --noEmit',
      lint: 'eslint .',
      'test:ui': 'vitest run --project ui',
    }
    expect([...reachableCommands(scripts.check, scripts)].sort()).toEqual([
      'eslint .',
      'tsc --noEmit',
      'vitest run --project ui',
    ])
  })

  it('stops at a script that calls itself', () => {
    expect([...reachableCommands('pnpm run loop', { loop: 'pnpm run loop' })]).toEqual(['pnpm run loop'])
  })
})

describe('unitsForPackage', () => {
  it('runs the plain check of a package that has nothing else', () => {
    expect(unitsForPackage('tests-js', { check: 'pnpm run typecheck && pnpm run test' })).toEqual([
      { pkg: 'tests-js', script: 'check' },
    ])
  })

  it('splits a package that declares only check:* sub-scripts', () => {
    expect(unitsForPackage('apps/desktop', { 'check:test:ui': 'pnpm run test:ui', 'check:lint': 'pnpm run lint' })).toEqual([
      { pkg: 'apps/desktop', script: 'check:test:ui' },
      { pkg: 'apps/desktop', script: 'check:lint' },
    ])
  })

  it('drops a check that only calls the sub-scripts, so desktop work is not run twice', () => {
    const scripts = {
      'check:lint': 'pnpm run typecheck && pnpm run lint',
      'check:test:ui': 'pnpm run test:ui',
      check: 'pnpm run check:lint && pnpm run test:ui',
      lint: 'eslint .',
      typecheck: 'tsc --noEmit',
      'test:ui': 'vitest run --project ui',
    }
    expect(unitsForPackage('apps/desktop', scripts)).toEqual([
      { pkg: 'apps/desktop', script: 'check:lint' },
      { pkg: 'apps/desktop', script: 'check:test:ui' },
    ])
  })

  it('keeps the plain check beside guards that were added next to it', () => {
    const scripts = {
      check: 'pnpm run typecheck && pnpm run test && pnpm run lint',
      'check:failure-copy': 'node scripts/check-failure-copy.mjs',
      'check:orphans': 'node scripts/check-orphan-modules.mjs',
      lint: 'eslint .',
      test: 'vitest run',
      typecheck: 'tsc -b . --noEmit',
    }
    expect(unitsForPackage('web', scripts)).toEqual([
      { pkg: 'web', script: 'check:failure-copy' },
      { pkg: 'web', script: 'check:orphans' },
      { pkg: 'web', script: 'check' },
    ])
  })

  it('contributes nothing for a package with no check at all', () => {
    expect(unitsForPackage('website', { build: 'x' })).toEqual([])
  })
})
