import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kind } from '../../main/resources/psychomode/scripts/lib.ts'

// The mod's side of it is in ChestsTest.java: what the player opens by hand has to be noted under the same names.
test('stacks are called what the mod calls them', () => {
  const all = JSON.parse(readFileSync(new URL('kinds.json', import.meta.url), 'utf8'))
  assert.ok(all.length)
  for (const { kind: name, item } of all) assert.equal(kind(item), name)
})