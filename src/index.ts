import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { evaluate } from '../snapshot/src/maps/bcassessment/bylaws/municipal/engine'
import {
  engineRevision,
  observation,
  projectSchema,
  siteSchema,
  savedInputs,
  verifyCatalogue,
  type Catalogue,
  type History,
} from '../snapshot/src/maps/bcassessment/bylaws/municipal/model'

const manifest = JSON.parse(readFileSync(new URL('../snapshot/manifest.json', import.meta.url), 'utf8'))
function data<T>(path: string): T {
  const buffer = readFileSync(new URL('../snapshot/' + path, import.meta.url))
  const digest = createHash('sha256').update(buffer).digest('hex')
  if (manifest.files[path] !== digest || (path.endsWith('/catalogue.json') && observation.catalogue !== digest)) {
    throw Error('Municipal snapshot digest mismatch')
  }
  return JSON.parse(buffer.toString('utf8')) as T
}
// Refuse mixed code and data snapshots even if the CLI is run without npm run verify.
for (const [path, digest] of Object.entries(manifest.files)) {
  if (!path.startsWith('src/maps/bcassessment/bylaws/municipal/')) continue
  const bytes = readFileSync(new URL('../snapshot/' + path, import.meta.url))
  if (createHash('sha256').update(bytes).digest('hex') !== digest)
    throw Error('Municipal engine file does not match the pinned snapshot.')
}
const catalogue = verifyCatalogue(data<Catalogue>('src/maps/bcassessment/bylaws/municipal/catalogue.json'))
if (data<{ edition: string }>('docs/research/prince-george-bylaws/municipal-backtest.json').edition !== engineRevision)
  throw Error('The public replay belongs to a different engine revision.')
const history: History = {
  amendments: data('packages/legal-rules/spatial/prince-george-zoning-amendments.json'),
  exhibits: data('packages/legal-rules/spatial/prince-george-zoning-exhibits.json'),
}
export const edition = {
  source: manifest.repo + '/tree/' + manifest.commit,
  observed: observation.observed,
  supportedDates: [...observation.previous, observation.observed],
  engineRevision,
  catalogue: observation.catalogue,
}

const proposal = z.strictObject({ site: siteSchema, project: projectSchema })

/** Accept measured inputs or a dated PGMaps export, never an imported judgement. */
export function screen(input: unknown) {
  const { site, project } =
    typeof input === 'object' && input !== null && 'format' in input ? savedInputs(input) : proposal.parse(input)
  return evaluate(catalogue, site, project, history)
}
