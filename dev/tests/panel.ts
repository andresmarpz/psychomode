// The panel and the settings, by what is on the screen.
// @internals
// @background
import { arena, check, command, done } from './test/check.ts'
import { click, key, open, press, shown } from './test/screen.ts'

const mc = java.type('net.minecraft.client.Minecraft').getInstance()
const mod = java.type('dev.psychomode.Psychomode'), Keys = java.type('net.minecraft.client.KeyMapping')
const Codes = java.type('com.mojang.blaze3d.platform.InputConstants'), J = Codes.KEY_J as number
const is = (name: string) => !!open() && open().getClass().getSimpleName() === name

// A key that nothing else uses: beside other mods the usual one may do two things already, H with MiniHUD.
const hand = mod.handKey(), usual = java.get(hand, 'key')
hand.setKey(java.type('com.mojang.blaze3d.platform.InputConstants$Type').KEYBOARD.getOrCreate(Codes.KEY_F13))
Keys.resetMapping()

if (open()) open().onClose()
await arena()
await check('its key opens it', async () => { command('dev key j 2'); return await until(() => is('ScriptsScreen'), 20) === true })
await check('it lists the scripts', () => { const s = shown(); return s.filter((t) => t === 'Run').length > 3 || s })
await check('the same key closes it', async () => { const used = key(J); await tick(2); return used && !open() || [used, `${open()}`] })
await check('a name with a j can be searched for', async () => {
  command('dev key j 2')
  await until(() => is('ScriptsScreen'), 20)
  const before = shown().length
  await press('Search')
  key(J)
  command('dev type jobs')
  await tick(3)
  const s = shown()
  return is('ScriptsScreen') && s.includes('Run') && s.length < before || s
})
await check('settings', async () => { await press('Settings'); return is('SettingsScreen') && shown().some((t) => t.startsWith('Take Controls')) || shown() })
await check('a key that does two things is shown', async () => {
  const other = mc.options.keyAdvancements, before = java.get(other, 'key')
  const text = () => shown().find((t) => t.startsWith('Take Controls')) ?? ''
  const alone = text()
  other.setKey(java.get(hand, 'key'))
  Keys.resetMapping()
  await press('Done')
  await press('Settings')
  const both = text()
  other.setKey(before)
  Keys.resetMapping()
  return !alone.includes('[') && both.includes('[') || [alone, both]
})
await check('it leads to the key binds and back', () => {
  // They pause the game, and with it this script: there and back without waiting.
  click('Take Controls')
  const there = is('KeyBindsScreen')
  open().onClose()
  return there && is('SettingsScreen') && !shown().find((t) => t.startsWith('Take Controls'))!.includes('[') || shown()
})
command('dev esc', 'dev esc')
await tick(3)
await check('all answers to a long question are on the screen', async () => {
  const answers = Array.from({ length: 12 }, (_, i) => `answer ${i + 1}`)
  const asked = ui.ask(answers.map((a) => `What ${a} means.`).join('\n'), answers)
  await until(() => is('AskScreen'), 20)
  const out = java.list(open().children()).filter((w: any) => w.getY() < 0 || w.getY() + w.getHeight() > open().height).map((w: any) => w.getMessage().getString())
  const all = answers.every((a) => shown().includes(a))
  await press('answer 12')
  return !out.length && all && await asked === 'answer 12' || out
})
hand.setKey(usual)
Keys.resetMapping()
mc.options.save()
done()
