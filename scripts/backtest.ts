import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { materialZones, cutoffFit } from '../snapshot/src/maps/bcassessment/bylaws/municipal/comparison'
import { screen, edition } from '../src/index'

const path = process.argv[2]
if (!path) throw Error('Supply the replay.json from the corresponding PGMaps public-data run.')
const raw = readFileSync(path)
const baseline = JSON.parse(
  readFileSync(
    new URL('../snapshot/docs/research/prince-george-bylaws/municipal-backtest.json', import.meta.url),
    'utf8',
  ),
)
assert.equal(createHash('sha256').update(raw).digest('hex'), baseline.sourceFile, 'Wrong replay revision')
interface Parcel {
  pid: string | null
  area: number
  field: string[]
  layers: Record<string, Record<string, number>>
}
interface Application {
  kind: string
  completed: number | null
  status: string
  parcel: number | null
}
const { parcels, applications }: { parcels: Parcel[]; applications: Application[] } = JSON.parse(raw.toString('utf8'))
const codes = new Set<string>()
const risks: Record<string, number> = {}
let compared = 0,
  equal = 0
const trials = [
  [0, 0],
  [5, 0],
  [5, 0.001],
  [5, 0.005],
  [5, 0.01],
  [5, 0.02],
  [5, 0.05],
].map(([floor, share]) => ({ floor, share, gains: 0, losses: 0, empty: 0 }))
const fit = { absent: 0, order: 0, possible: 0 }
let reversals = 0,
  noCommon = 0
const queue: number[] = []
for (const [feature, row] of parcels.entries()) {
  const minimum = Math.max(5, 0.01 * row.area)
  const overlays = Object.entries(row.layers).map(([id, parts]) => {
    const labels = Object.entries(parts).map(([name, squareMetres]) => ({ name, squareMetres }))
    const squareMetres = labels.reduce((sum, l) => sum + l.squareMetres, 0)
    return {
      id: id === 'zones' ? 'zoning' : id,
      labels,
      squareMetres,
      notes: [],
      status: !labels.length ? 'no-overlap' : squareMetres <= minimum ? 'review' : 'mapped',
    }
  })
  const r = screen({
    site: { pid: row.pid, address: '', parcelArea: row.area, outsideCity: false, overlays, notes: [] },
    project: { date: edition.observed, work: ['principal', 'subdivision'] },
  })
  assert(r.current)
  for (const code of r.zones) codes.add(code)
  const material = r.zones.filter((code) => row.layers.zones[code] > minimum).sort()
  if (row.field.length && material.length) {
    compared++
    const same = material.join('|') === row.field.join('|')
    for (const trial of trials) {
      const next = materialZones(row.layers.zones, row.area, trial.floor, trial.share)
      if (!next.length) trial.empty++
      if (next.join('|') === row.field.join('|')) {
        if (!same) trial.gains++
      } else if (same) trial.losses++
    }
    if (same) equal++
    else {
      queue.push(feature)
      fit[cutoffFit(row.field, row.layers.zones)]++
      if (!material.some((k) => row.field.includes(k))) noCommon++
      const result = screen({
        site: {
          pid: row.pid,
          address: '',
          parcelArea: row.area,
          outsideCity: false,
          overlays,
          notes: [],
          cityZoning: { attribute: row.field, mapped: material, records: 1 },
        },
        project: { date: edition.observed, work: ['subdivision'], form: 'single', numbers: { area: 1000, width: 25 } },
      })
      assert(result.findings.some((f) => f.id === 'zone.cadastre' && f.status === 'conflict'))
      assert.deepEqual(screen(JSON.parse(JSON.stringify(result))).zoneOptions, result.zoneOptions)
      if (
        material.length === 1 &&
        row.field.length === 1 &&
        ['area.min', 'width.min'].some((suffix) => {
          const states = [material[0], row.field[0]].map(
            (code) =>
              result.findings.find((f) => f.id.startsWith(code + '.subdivision.') && f.id.endsWith(suffix))
                ?.conditionalStatus,
          )
          return states.includes('outside') && states.includes('within')
        })
      )
        reversals++
    }
  }
  for (const id of Object.keys(baseline.positiveOverlap)) {
    const finding = r.findings.find((f) => f.id === 'dp.' + id)
    assert(finding, 'Missing protection area finding')
    if (finding.status !== 'inactive') risks[id] = (risks[id] ?? 0) + 1
  }
}
const variances = applications.filter(
  (a) => a.kind === 'DEVELOPMENT VARIANCE PERMIT' && a.status === 'COMPLETED' && a.completed && a.parcel !== null,
)
assert.equal(createHash('sha256').update(JSON.stringify(queue)).digest('hex'), baseline.parcelComparison.queueDigest)
assert.deepEqual(fit, baseline.parcelComparison.cutoffFit)
assert.deepEqual(trials, baseline.parcelComparison.sensitivity)
assert.equal(noCommon, baseline.parcelComparison.noCommon)
assert.equal(reversals, baseline.parcelComparison.subdivisionReversals)
const denied = applications.filter(
  (a) => a.kind === 'DEVELOPMENT VARIANCE PERMIT' && a.status === 'DENIED' && a.completed && a.parcel !== null,
)
const completedSites = new Set(variances.map((a) => a.parcel))
const varianceCandidates = {
  denied: denied.length,
  totalFeatures: new Set([...variances, ...denied].map((a) => a.parcel)).size,
  bothStatuses: [...new Set(denied.map((a) => a.parcel))].filter((p) => completedSites.has(p)).length,
  completed: variances.length,
  distinctFeatures: new Set(variances.map((a) => a.parcel)).size,
}
assert.deepEqual(varianceCandidates, baseline.applications.varianceCandidates)
const metrics = {
  features: parcels.length,
  withPid: parcels.filter((row) => row.pid !== null && /^\d{9}$/.test(row.pid)).length,
  compared,
  equal,
  different: compared - equal,
  distinctCodes: codes.size,
}
assert.equal(baseline.parcelComparison.crossCheck.checked, metrics.different)
assert.equal(baseline.parcelComparison.crossCheck.matchingCodes, metrics.different)
for (const [key, value] of Object.entries(metrics)) assert.equal(value, baseline.parcelComparison[key], key)
assert.deepEqual(risks, baseline.positiveOverlap)
console.log(
  JSON.stringify(
    {
      date: edition.observed,
      engine: edition.engineRevision,
      metrics,
      reversals,
      noCommon,
      fit,
      positiveOverlap: risks,
      varianceCandidates,
    },
    null,
    2,
  ),
)
