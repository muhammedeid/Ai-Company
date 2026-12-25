import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { baseTeam } from './team.mjs'
import { entry, names, path, read, requireThat } from './common.mjs'

entry(() => {
  const check = process.argv[2] === '--check'
  requireThat(check || !process.argv[2], 'Usage: node scripts/sync.mjs [--check]')
  const staff = baseTeam()
  const output = new Map()
  for (const a of staff.values()) {
    output.set('.claude/agents/' + a.id + '.md', a.source)
    output.set('.claude/skills/' + a.skill + '/SKILL.md', a.guide)
    if (a.lore) output.set('.claude/skills/' + a.skill + '/CRAFT.md', a.lore)
    // OpenCode inherits the owner's selected model. Never guess a provider ID.
    output.set('.opencode/agents/' + a.id + '.md', [
      '---', 'description: ' + JSON.stringify(a.description), 'mode: subagent',
      'permission:', '  "*": ask', '  read: allow', '  glob: allow', '  grep: allow',
      '  external_directory: deny', '  webfetch: deny', '  task: deny',
      '  edit: ' + (a.tools.includes('Edit') ? 'ask' : 'deny'),
      '  bash: ' + (a.tools.includes('Bash') ? 'ask' : 'deny'), '---',
      a.body.trim(), '', 'Use office/skills/' + a.skill + '/SKILL.md' + (a.lore ? ' and the CRAFT.md beside it.' : '.'), ''
    ].join('\n'))
  }
  for (const folder of ['.claude/agents', '.opencode/agents']) {
    if (existsSync(path(folder))) for (const id of names(folder)) {
      requireThat(staff.has(id), 'Unmanaged agent in ' + folder + ' — review ' + id + ' before syncing.')
    }
  }
  let changes = 0
  for (const [file, expected] of output) {
    if (existsSync(path(file)) && read(file) === expected) continue
    requireThat(!check, 'Missing or stale copy: ' + file + '. Run node scripts/sync.mjs')
    mkdirSync(dirname(path(file)), { recursive: true })
    writeFileSync(path(file), expected)
    changes++
  }
  console.log(staff.size + ' people, ' + output.size + ' copies checked, ' + changes + ' updated.')
})
