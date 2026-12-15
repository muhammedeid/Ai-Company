import { enableClaude, diagnoseClaude } from '../apps/api/src/claude.mjs'

enableClaude()
const {version,status} = await diagnoseClaude()
console.log('Claude Code | version=' + (version ?? 'unknown') + ' | status=' + status)
if (status !== 'signed-in') process.exitCode = 1
