// Makes a clip of each folder of pictures that dev/bench/motion.ts kept with film=true, with ffmpeg:
//   node dev/bench/clips.mjs run/motion <where to>
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
const from = resolve(process.argv[2]), to = resolve(process.argv[3])
mkdirSync(to, { recursive: true })
for (const name of readdirSync(from).filter((n) => statSync(join(from, n)).isDirectory())) {
  const files = readdirSync(join(from, name)).filter((f) => f.endsWith('.png')).sort()
  if (files.length < 10) { console.log(`${name}: only ${files.length} pictures`); continue }
  const list = files.map((f, i) => `file '${join(from, name, f).replaceAll('\\', '/')}'\nduration ${((i + 1 < files.length ? +files[i + 1].slice(0, 7) : +f.slice(0, 7) + 33) - +f.slice(0, 7)) / 1000}`).join('\n')
  const file = join(to, `${name}.txt`), out = join(to, `${name}.mp4`)
  writeFileSync(file, list)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', file, '-vf', 'fps=30,pad=ceil(iw/2)*2:ceil(ih/2)*2', '-pix_fmt', 'yuv420p', '-crf', '20', out], { windowsHide: true })
  console.log(`${name}: ${files.length} pictures, ${(statSync(out).size / 1e6).toFixed(1)} MB`)
}
