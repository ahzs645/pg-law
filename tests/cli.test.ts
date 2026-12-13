import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import example from '../examples/height.json'
import { edition, screen } from '../src/index'

describe('offline evaluator', () => {
  it('replays a scoped export and disregards saved findings and links', () => {
    const result = screen(example)
    const previous = JSON.parse(JSON.stringify(result))
    expect(previous.findings).toContainEqual(
      expect.objectContaining({ id: 'RS2.principal.10.2.5(3).height.max', status: 'outside', page: 130 }),
    )
    expect(result.observation.catalogue).toBe(edition.catalogue)
    expect(screen({ ...previous, sources: {}, findings: [] })).toEqual(result)
    expect(() => screen({ ...previous, observation: { ...previous.observation, observed: '2001-01-01' } })).toThrow()
  })
  it('replays a previous observation but rejects a mismatched version or date', () => {
    const r = screen({ ...example, project: { ...example.project, date: '2026-12-11' } })
    expect(edition.supportedDates).toContain(r.project.date)
    expect(r.engineRevision).toBe(edition.engineRevision)
    expect(screen(r)).toEqual(r)
    expect(() => screen({ ...r, engineRevision: '0'.repeat(64) })).toThrow()
    expect(() => screen({ ...r, project: { ...r.project, date: '2002-02-02' } })).toThrow()
  })
  it('recomputes conflicting City zones and their conditional measurements', () => {
    const r = screen({
      site: { ...example.site, cityZoning: { attribute: ['AR3'], mapped: ['RS2'], records: 1 } },
      project: { date: edition.observed, work: ['subdivision'], form: 'single', numbers: { area: 1000, width: 25 } },
    })
    const replay = screen(JSON.parse(JSON.stringify({ ...r, zoneOptions: [], findings: [] })))
    expect(replay.zones).toEqual(['RS2', 'AR3'])
    expect(
      replay.findings.filter((f) => f.id.endsWith('.area.min')).map((f) => [f.status, f.conditionalStatus]),
    ).toEqual([
      ['review', 'within'],
      ['review', 'outside'],
    ])
  })
  it('withholds current rules at another date', () => {
    const r = screen({ ...example, project: { ...example.project, date: '2020-02-02' } })
    expect(r.current).toBe(false)
    expect(r.zones).toEqual([])
    expect(r.findings.map((f) => f.id)).toEqual(['edition'])
  })
  it('rejects ambiguous or malformed external input', () => {
    const { site, project } = example
    expect(() => screen({ site: { ...site, overlays: [...site.overlays, ...site.overlays] }, project })).toThrow()
    expect(() => screen({ site, project: { ...project, numbers: { height: -1 } } })).toThrow()
    expect(() => screen({ site: { ...site, outsideCity: 'false' }, project })).toThrow()
  })
  it('writes new files only and keeps private input out of diagnostics', () => {
    const folder = mkdtempSync(join(tmpdir(), 'municipal-test-'))
    const invoke = (...args: string[]) =>
      spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], { encoding: 'utf8' })
    try {
      const output = join(folder, 'output.json')
      const first = invoke('examples/height.json', output)
      expect(first.status).toBe(0)
      expect(first.stdout).toBe('')
      const text = readFileSync(output, 'utf8')
      expect(JSON.parse(text).current).toBe(true)
      expect(invoke('examples/height.json', output).status).toBe(1)
      expect(readFileSync(output, 'utf8')).toBe(text)
      const invalid = join(folder, 'private.json')
      writeFileSync(invalid, '{"private":"sensitive case"}')
      const rejected = invoke(invalid)
      expect(rejected.status).toBe(1)
      expect(rejected.stdout + rejected.stderr).not.toContain('sensitive case')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }, 15000)
})
