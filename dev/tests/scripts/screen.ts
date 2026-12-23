// @library
// The open screen, for the tests in dev/tests with `// @internals`: import { press, shown } from './test/screen.ts'

const mc = java.type('net.minecraft.client.Minecraft').getInstance()

export const open = () => mc.gui.screen()

/** Opens or closes nothing itself: gives the screen a key, as the keyboard does. */
export const key = (code: number) => open().keyPressed(java.type('net.minecraft.client.input.KeyEvent').new(code, 0, 0, false)) as boolean

function widgets(of: any, out: any[] = []) {
  for (const w of java.list(of.children())) {
    if (java.has(w, 'children')) widgets(w, out)
    else out.push(w)
  }
  return out
}

/** The text of every button and field of the screen, from the top. */
export const shown = () => widgets(open()).map((w) => w.getMessage().getString() as string)

/** Clicks the button whose text begins so, or the one of a row after it: `skip` 1 is the next. */
export function click(text: string, skip = 0) {
  const all = widgets(open()), at = all.findIndex((w) => w.getMessage().getString().startsWith(text))
  if (at < 0) throw new Error(`no ${text} among ${shown().join(', ')}`)
  const w = all[at + skip]
  player.command(`dev click ${w.getX() + (w.getWidth() >> 1)} ${w.getY() + (w.getHeight() >> 1)}`)
}

export async function press(text: string, skip = 0) {
  click(text, skip)
  await tick(3)
}
