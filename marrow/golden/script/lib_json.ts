const v = { a: 1, b: [true, null, undefined, 'x\n"\u0001'], c: { d: -0, e: NaN, f: undefined, g: () => 1 }, 2: 'two' }
console.log(JSON.stringify(v))
console.log(JSON.stringify(v, null, 2))
console.log(JSON.stringify([1, [2, {}], []], undefined, '\t'))
console.log(JSON.stringify('Ã©â‚¬'), JSON.stringify(undefined), JSON.stringify(null), JSON.stringify(1e21), JSON.stringify(new Map([[1, 2]])))
console.log(JSON.stringify({ at: { toJSON: (key) => 'in ' + key } }), JSON.stringify(v, ['a', 'c', 'd']))
console.log(JSON.stringify(v, (k, x) => typeof x === 'number' ? x * 2 : x))
const back = JSON.parse('{"b":1,"a":[2,{"c":null}],"1":true,"b":3,"u":"\\u00e9"}')
console.log(back, Object.keys(back))
console.log(JSON.parse('[1,2,3]', (k, x) => typeof x === 'number' ? x + 1 : x), JSON.parse('5'), JSON.parse('"s"'))
try { JSON.parse('{oops') } catch (e) { console.log(e.name) }
const twice = { x: 1 }
console.log(JSON.stringify([twice, twice]))
