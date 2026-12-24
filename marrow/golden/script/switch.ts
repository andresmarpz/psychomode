function kind(v: unknown) {
  switch (v) {
    case 1:
    case 2:
      return 'small'
    case 'a': {
      const local = 'letter'
      return local
    }
    default:
      return 'other'
    case null:
      return 'nothing'
  }
}
console.log(kind(1), kind(2), kind('a'), kind(null), kind(undefined), kind(3))
let trail = ''
for (let i = 0; i < 5; i++) {
  switch (i) {
    case 0: trail += 'zero '
    case 1: trail += 'fall '; break
    case 2: continue
    default: trail += i + ' '
  }
  trail += '| '
}
console.log(trail)
