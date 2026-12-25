const require = (n) => __ps_module({ './lib/base.ts': 'lib/base.ts', './lib/more.ts': 'lib/more.ts', './base.ts': 'lib/base.ts' }[n]); const __ps_m1 = (typeof require.__esm === 'function' ? require.__esm("./lib/base.ts") : require("./lib/base.ts")); const count = __ps_m1["count"]; const bump = __ps_m1["bump"]; const NAME = __ps_m1["NAME"]; const Box = __ps_m1["Box"];
const __ps_m2 = (typeof require.__esm === 'function' ? require.__esm("./lib/more.ts") : require("./lib/more.ts")); const twice = __ps_m2["twice"]; const mine = __ps_m2["label"]; const later = __ps_m2["later"];

const local = 'entry'
console.log(count, bump(), count)
console.log(twice(), count, NAME, mine, local)
console.log(await later(), count)
const b: any = new Box('boxed')
console.log(b.what, b instanceof Box)
__ps_m1.boom()