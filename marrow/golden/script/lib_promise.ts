const wait = async (n: number, v: any) => { await tick(n); return v }
console.log(await Promise.all([wait(2, 'a'), 'b', wait(1, 'c')]))
console.log(await Promise.race([wait(3, 'slow'), wait(1, 'fast')]))
console.log(await Promise.all([]), await Promise.resolve(5), await Promise.allSettled([wait(1, 1), Promise.reject('no')]))
console.log(await wait(1, 2).then((x) => x * 3).then(undefined, () => 0))
console.log(await Promise.reject(new Error('bad')).catch((e) => e.message))
console.log(await wait(1, 'kept').finally(() => console.log('finally')))
try { await Promise.all([wait(5, 1), Promise.reject(new TypeError('first'))]) } catch (e) { console.log(e.name, e.message, ticks() < 100) }
const made = new Promise((resolve) => { resolve(wait(1, 'followed')); resolve('second') })
console.log(await made)
wait(1, 1).then(() => console.log('then runs'))
console.log('before')
await tick(3)
