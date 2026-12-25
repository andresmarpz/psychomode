// Run by pickup.test.ts inside the stand-in game: gives how many are counted right when picking up is over.
import { pickUp } from '../../main/resources/psychomode/scripts/lib.ts'

const given = globalThis as any
await pickUp(given.args.items)
given.result(given.inventory.count(given.args.count))
