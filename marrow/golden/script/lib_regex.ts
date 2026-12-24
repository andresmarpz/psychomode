const line = 'take 12 oak_log, 3 stick'
console.log(/\d+/.test(line), /^oak/.test(line), line.match(/\d+/)[0], line.match(/\d+/g), line.match(/zz/), line.match(/zz/g))
const m = line.match(/(\d+)\s+(?<item>\w+)/)
console.log(m[0], m[1], m[2], m.index, m.groups.item, m.length, m.input === line)
const g = /(\d+) (\w+)/g
let hit
while ((hit = g.exec(line)) !== null) console.log(hit[1], hit[2], hit.index, g.lastIndex)
console.log([...line.matchAll(/\d+/g)].map((x) => x[0] + '@' + x.index), line.search(/oak/), line.search('zz'))
console.log(new RegExp('^(oak|birch)_log$').test('birch_log'), new RegExp('A', 'i').test('a'), /a/.source, /a/gi.flags, String(/x\/y/g))
console.log('a1b2c3'.split(/(\d)/), 'aaa'.replace(/a/y, 'b'), 'John Smith'.replace(/(\w+)\s(\w+)/, '$2, $1'))
for (let i = 0; i < 3; i++) console.log(/o/g.test('foo'))
try { new RegExp('(') } catch (e) { console.log(e.name) }
