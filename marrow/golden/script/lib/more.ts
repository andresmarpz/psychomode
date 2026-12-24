import { bump, count } from './base.ts'
console.log('more runs', count)
const local = 'more'
function twice() { bump(); return bump() }
export { twice, local as label }
export async function later() { await tick(); return bump() }
