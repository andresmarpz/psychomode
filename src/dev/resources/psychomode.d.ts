/** Only in the debug game. */
declare const psychomodeDev: {
  /** As player.command, without its limit. */
  command(command: string): void
  /** Types into the console of the test server. */
  console(command: string): void
  /** Nothing gets from or to the test server for so many milliseconds, and then all of it at once. */
  hold(ms: number): void
  /** Another player comes onto the test server; what follows is what they do. They have no body here but the one one sees. */
  joins(name: string): Promise<void>
  leaves(): void
  other(): { id: number; x: number; y: number; z: number; health: number; menu: string | null; items: { slot: number; id: string; count: number }[] }
  /** Walks there in a straight line. */
  goes(at: At): Promise<void>
  /** Right-clicks the top of a block. */
  uses(at: At): void
  /** Moves the stack in a slot of the open menu over to the other side. */
  clicks(slot: number): void
  closes(): void
  /** Breaks a block, which has to take no more than so many ticks. */
  breaks(at: At, ticks: number): Promise<void>
  /** Hits the character. */
  hits(): void
  above(at: At, by?: number): { at: Pos; all: Pos[] }
  /** Always fails, with NoLuck when it gets a text. */
  fail(text?: string): never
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
  /** Whether the last call of never was given up. */
  cancelled(): boolean
}
interface Events { 'psychomodeDev.slept': { ms: number } }
