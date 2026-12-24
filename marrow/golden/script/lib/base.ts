console.log('base runs')
export let count = 0
export function bump() { return ++count }
export const NAME = 'base', hidden = 'h'
export interface Shape { a: number }
export class Box { constructor(public_: string) { (this as any).what = public_ } }
