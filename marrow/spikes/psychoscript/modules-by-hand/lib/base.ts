const exports = {}; exports.__esModule = true; console.log('base runs')
let count = 0
function bump() { return ++count }
const NAME = 'base', hidden = 'h'

class Box { constructor(public_) { this.what = public_ } }
function boom() { throw new Error('thrown on line 7 of base') }
exports["count"] = count;
exports["bump"] = bump;
exports["NAME"] = NAME;
exports["Box"] = Box;
exports["boom"] = boom;
return exports