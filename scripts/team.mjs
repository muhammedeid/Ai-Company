import { read, names, slug, requireThat, json } from './common.mjs'

function field(source, key) {
  const found = source.split('\n').find(row => row.startsWith(key + ': '))
  requireThat(found, 'Missing profile field ' + key)
  return found.slice(key.length + 2).trim()
}
export function team() {
  const routes = json('office/routing.json')
  const all = names('office/agents').map(id => {
    const source = read('office/agents/' + id + '.md')
    const [before, header, body] = source.split(/^---$/m)
    requireThat(!before && body && field(header, 'name') === id, 'Bad agent header for ' + id)
    const description = field(header, 'description')
    const model = field(header, 'model')
    const tools = field(header, 'tools').split(', ')
    const role = field(body, '- Display name')
    const manager = slug(field(body, '- Reports to'))
    const skill = slug(field(body, '- Skills'))
    const route = slug(field(body, '- Preferred route'))
    requireThat(Object.hasOwn(routes, route) && ['opus','sonnet','haiku','inherit'].includes(model), 'Unknown route or model for ' + id)
    const guide = read('office/skills/' + skill + '/SKILL.md')
    requireThat(header.includes('skills:\n  - ' + skill + '\n') && field(guide, 'name') === skill &&
      field(guide, 'description') && guide.includes('\n1. '), 'Invalid skill for ' + id)
    return { id, role, manager, skill, route, model, tools, source, description, body, guide }
  })
  requireThat(all.length && new Set(all.map(a => a.skill)).size === all.length, 'Each agent needs a unique starter skill.')
  const byId = new Map(all.map(a => [a.id, a]))
  for (const a of all) {
    const seen = new Set([a.id])
    let boss = a.manager
    while (boss !== 'owner') {
      requireThat(byId.has(boss) && !seen.has(boss), 'Invalid reporting line for ' + a.id)
      seen.add(boss)
      boss = byId.get(boss).manager
    }
  }
  return byId
}
