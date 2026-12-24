/** Only in the debug game. */
declare const psychomodeDev: {
  /** As player.command, without its limit. */
  command(command: string): void
  /** Types into the console of the test server. */
  console(command: string): void
  /** Nothing gets from or to the test server for so many milliseconds, and then all of it at once. */
  hold(ms: number): void
  /** The player's own finger on the use button: down with true, up again with false. */
  use(down: boolean): void
  /** A click of the player's own on the top of a block, also while a menu is open. */
  useOn(at: At): void
  /** The player closes the menu that is open. */
  closeMenu(): void
  above(at: At, by?: number): { at: Pos; all: Pos[] }
  /** Always fails, with NoLuck when it gets a text. */
  fail(text?: string): never
  /** Whatever moves the character fails for so many ticks. */
  breakBody(ticks: number): void
  /** Takes some milliseconds and gives them back. */
  slow(ms: number): Promise<number>
  never(): Promise<never>
  /**
   * Measures what the mod costs the game for some ticks, a second from now, under a name. Gives what was measured before:
   * for each part how often it ran, and its times in microseconds.
   */
  cost(name?: string, ticks?: number): Record<string, Record<string, { n: number; mean?: number; median?: number; p99?: number; second?: number; worst?: number }>>
  /**
   * Records how the character moves in each frame, from true to false, which gives it as lines with commas; a name keeps it
   * in motion/ in the game's folder too. dev/tests/scripts/motion.ts makes figures of it. With a name at the start it
   * keeps pictures there, 30 a second, each called by its millisecond.
   */
  motion(on: boolean, name?: string): string
  /** Milliseconds, with fractions, to measure with. */
  now(): number
  /** Notes the time of something between trace(true) and trace(false), which writes all marks to trace.txt in the game's folder. */
  mark(what: string): void
  trace(on: boolean): void
  /** Whether work for agents is done between frames. */
  between(on: boolean): boolean
  /** From where in the game that was done since the last call, and how often. */
  visits(): Record<string, number>
  /** The most frames a second, as when the game is minimised (10); 0 for what the game wants. */
  frames(most: number): void
  /** Whether the last call of never was given up. */
  cancelled(): boolean
}
interface Events { 'psychomodeDev.slept': { ms: number } }
