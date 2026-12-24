// Writes marrow/psychomode/names.blood: every function scripts can call, as the Fabric mod registers them.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** A line `s path` or `a path` for each, sorted by path. */
export function functions(root) {
  const dir = join(root, 'src', 'main', 'java', 'dev', 'psychomode', 'api')
  const found = []
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.java'))) {
    const code = readFileSync(join(dir, file), 'utf8')
    for (const [, kind, path] of code.matchAll(/\b(now|later)\("([\w.]+\.[\w.]+)"/g)) found.push([path, kind === 'now' ? 's' : 'a'])
  }
  return found.sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, kind]) => `${kind} ${path}`)
}

export function names(root) {
  return [
    '// Written by dev/marrow-names.mjs from the Java mod; don\'t edit.',
    'namespace psychomode',
    '',
    '/// A line for each function: `s` answers at once, `a` is awaited. Its line is its id.',
    `pub const NAMES: str = "${functions(root).join('\\n')}\\n"`,
    '',
  ].join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(join(root, 'marrow', 'psychomode', 'names.blood'), names(root))
