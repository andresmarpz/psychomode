const exports = {}; exports.__esModule = true; const require = (n) => __ps_module({ './lib/base.ts': 'lib/base.ts', './lib/more.ts': 'lib/more.ts', './base.ts': 'lib/base.ts' }[n]); const tick = async () => {}; const __ps_m1 = (typeof require.__esm === 'function' ? require.__esm("./base.ts") : require("./base.ts")); const bump = __ps_m1["bump"]; const count = __ps_m1["count"];
console.log('more runs', count)
const local = 'more'
function twice() { bump(); return bump() }

async function later() { await tick(); return bump() }
exports["twice"] = twice;
exports["label"] = local;
exports["later"] = later;
return exports