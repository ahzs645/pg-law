import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { edition, screen } from './index'

const [input, output, ...extra] = process.argv.slice(2)
if (input === '--edition' && !output) console.log(JSON.stringify(edition, null, 2))
else if (!input || extra.length) {
  console.error('Usage: npm run --silent evaluate -- INPUT.json [NEW-OUTPUT.json]')
  process.exitCode = 2
} else {
  try {
    const file = statSync(input)
    if (!file.isFile() || file.size > 2_000_000) throw Error('Invalid file')
    const result = screen(JSON.parse(readFileSync(input, 'utf8')))
    const json = JSON.stringify(result, null, 2) + '\n'
    if (output) writeFileSync(output, json, { flag: 'wx', mode: 0o600 })
    else process.stdout.write(json)
  } catch (error) {
    // Never echo a validation error containing site or project information.
    console.error(
      (error as NodeJS.ErrnoException).code === 'EEXIST'
        ? 'Output already exists. Choose a new file.'
        : 'Unable to evaluate. Check the input, public edition and file paths. Input must be a JSON file up to 2 MB.',
    )
    process.exitCode = 1
  }
}
