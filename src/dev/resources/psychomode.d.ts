/** Only in the debug game. */
declare const psychomodeDev: {
  /** As player.command, without its limit. */
  command(command: string): void
  /** Types into the console of the test server. */
  console(command: string): void
  above(at: At, by?: number): { at: Pos; all: Pos[] }
  /** Always fails, with NoLuck when it gets a text. */
  fail(text?: string): never
  /** Takes some milliseconds and gives them back. */
  slow(ms: number): Promise<number>
  never(): Promise<never>
  /** Whether the last call of never was given up. */
  cancelled(): boolean
}
interface Events { 'psychomodeDev.slept': { ms: number } }
