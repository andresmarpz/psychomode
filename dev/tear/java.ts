// Calls the mod's own Java classes, in a process beside the test. `gradlew tearHost` says where they are.
import { type ChildProcess, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const classpath = fileURLToPath(new URL('../../build/tear.classpath', import.meta.url))
let host: ChildProcess | undefined
const waiting: ((answer: any) => void)[] = []

function start() {
  if (!existsSync(classpath)) throw new Error('run gradlew tearHost first')
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
  const child = spawn(java, ['--enable-native-access=ALL-UNNAMED', `@${classpath}`, 'dev.psychomode.TearHost'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true })
  createInterface({ input: child.stdout! }).on('line', (line) => waiting.shift()?.(JSON.parse(line)))
  child.on('exit', () => { host = undefined; waiting.splice(0).forEach((answer) => answer({ error: 'Java ended' })) })
  // It ends with its input, and does not keep the test alive.
  child.unref()
  for (const s of [child.stdin, child.stdout]) (s as any).unref?.()
  return child
}

export async function java<T>(request: Record<string, unknown>): Promise<T> {
  host ??= start()
  const answer = await new Promise<any>((resolve) => {
    waiting.push(resolve)
    ;(host!.stdout as any).ref?.()
    host!.stdin!.write(JSON.stringify(request) + '\n')
  })
  if (!waiting.length) (host?.stdout as any)?.unref?.()
  if (answer.error) throw new Error(answer.error)
  return answer
}
