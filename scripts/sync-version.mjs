// package.json holds the only version. Gemini CLI refuses an extension
// without one, so this writes it into gemini-extension.json. `npm version`
// runs it through the package's version script. release.yml stamps
// server.json when it publishes to the MCP Registry.
import { readFile, writeFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const { version } = JSON.parse(await readFile(new URL('package.json', root)))
const file = new URL('gemini-extension.json', root)
const gemini = JSON.parse(await readFile(file))
gemini.version = version
await writeFile(file, `${JSON.stringify(gemini, null, 2)}\n`)
