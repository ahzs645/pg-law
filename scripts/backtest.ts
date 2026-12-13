import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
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
for (const row of parcels) {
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
    if (material.join('|') === row.field.join('|')) equal++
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
const varianceCandidates = {
  completed: variances.length,
  distinctFeatures: new Set(variances.map((a) => a.parcel)).size,
}
assert.deepEqual(varianceCandidates, baseline.applications.varianceCandidates)
const metrics = { features: parcels.length, compared, equal, different: compared - equal, distinctCodes: codes.size }
for (const [key, value] of Object.entries(metrics)) assert.equal(value, baseline.parcelComparison[key], key)
assert.deepEqual(risks, baseline.positiveOverlap)
console.log(
  JSON.stringify(
    { date: edition.observed, engine: edition.engineRevision, metrics, positiveOverlap: risks, varianceCandidates },
    null,
    2,
  ),
)
