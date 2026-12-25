// @name files-probe
// @description Marrow test games only: times the Files service for a minute; the rounds are lines in latest.log
// First put a file into config/psychomode/agent/in of the game. Open the pause menu while it runs.

declare const psychomodeDev: { files(seconds: number): string }

log(psychomodeDev.files(60))