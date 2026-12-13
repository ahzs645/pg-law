import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { strict as assert } from 'node:assert'

const root = fileURLToPath(new URL('../snapshot/', import.meta.url))
const municipal = 'src/maps/bcassessment/bylaws/municipal/'
const files = [
  'LICENSE',
  ...[
    'engine.ts',
    'comparison.ts',
    'engine.test.ts',
    'model.ts',
    'permits.ts',
    'zoning.ts',
    'catalogue.json',
    'observation.json',
    'revision.json',
    'contracts.json',
  ].map((name) => municipal + name),
  'packages/legal-rules/spatial/prince-george-zoning-amendments.json',
  'packages/legal-rules/spatial/prince-george-zoning-exhibits.json',
  'docs/research/prince-george-bylaws/municipal-backtest.json',
  'docs/research/prince-george-bylaws/council-variances.json',
]
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const read = (path) => readFileSync(join(root, path))
const json = (path) => JSON.parse(read(path))
const repo = 'https://github.com/ahzs645/PGMaps'
const [mode, checkout, ref] = process.argv.slice(2)
if (mode === '--sync') {
  if (!checkout || !ref || !/^[a-f0-9]{40}$/.test(ref))
    throw Error('Supply the PGMaps checkout and the full reviewed commit SHA.')
  const records = files.map((path) => {
    const data = execFileSync('git', ['-C', checkout, 'show', ref + ':' + path], { maxBuffer: 8 * 1024 * 1024 })
    return { path, data }
  })
  const manifest = { repo, commit: ref, files: Object.fromEntries(records.map((r) => [r.path, sha(r.data)])) }
  for (const { path, data } of records) {
    const destination = join(root, path)
    mkdirSync(dirname(destination), { recursive: true })
    writeFileSync(destination, data)
  }
  writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
}
const manifest = json('manifest.json')
assert.equal(manifest.repo, repo)
assert.match(manifest.commit, /^[a-f0-9]{40}$/)
assert.deepEqual(Object.keys(manifest.files), files)
for (const path of files)
  assert.equal(sha(read(path)), manifest.files[path], path + ' differs from the recorded PGMaps file')
const observation = json(municipal + 'observation.json')
assert.equal(
  json(municipal + 'revision.json').engine,
  json('docs/research/prince-george-bylaws/municipal-backtest.json').edition,
)
assert.equal(observation.catalogue, manifest.files[municipal + 'catalogue.json'])
assert.equal(observation.observed, json('docs/research/prince-george-bylaws/municipal-backtest.json').date)
console.log(
  'Verified ' +
    files.length +
    ' files from ' +
    repo +
    '/tree/' +
    manifest.commit +
    ' · observed ' +
    observation.observed,
)
