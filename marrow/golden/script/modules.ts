import { count, bump, NAME, Box, type Shape } from './lib/base.ts'
import { twice, label as mine, later } from './lib/more.ts'
import type { Shape as Other } from './lib/base.ts'
const local = 'entry'
console.log(count, bump(), count)
console.log(twice(), count, NAME, mine, local)
console.log(await later(), count)
const b: any = new Box('boxed')
console.log(b.what, b instanceof Box)
