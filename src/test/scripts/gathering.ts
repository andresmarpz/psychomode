// Run by gather.test.ts inside the stand-in game: gives why gathering ended short.
import { gather, type Short } from '../../main/resources/psychomode/scripts/lib.ts'

const given = globalThis as any
let why: Short | 'enough' = 'enough'
await gather(given.args.block, given.args.count, { builds: given.args.builds, onShort: (w) => { why = w } })
given.result(why)
