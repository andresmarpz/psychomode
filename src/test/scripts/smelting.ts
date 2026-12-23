// Run by smelt.test.ts inside the stand-in game.
import { smelt } from '../../main/resources/psychomode/scripts/lib.ts'

const given = globalThis as any
given.result(await smelt(given.args.item, given.args.count, {}).catch((e: Error) => `${e.name}: ${e.message}`))
