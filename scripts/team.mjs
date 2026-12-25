import { existsSync, statSync } from 'node:fs'
import { read as fresh, names, slug, requireThat, json, line, path } from './common.mjs'

// Every status request checks the whole team, and opening some thirty files each time is slow on Windows.
// A file is read again as soon as its time or size changes. Two edits within one tick of the clock look the same,
// so a text that was read right after an edit is not trusted the next time.
const kept = new Map()
function read(rel) {
  const at = Date.now(), { mtimeMs, ctimeMs, size } = statSync(path(rel))
  const version = [mtimeMs, ctimeMs, size].join(), old = kept.get(rel)
  if (old?.version === version && old.at - Math.max(mtimeMs, ctimeMs) > 100) return old.text
  const text = fresh(rel)
  kept.set(rel, { version, at, text })
  return text
}

function field(source, key) {
  const found = source.split('\n').find(row => row.startsWith(key + ': '))
  requireThat(found, 'Missing profile field ' + key)
  return found.slice(key.length + 2).trim()
}
export function baseTeam() {
  const routes = JSON.parse(read('office/routing.json'))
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
    // The part of the skill that goes along with every request of this employee, so it has to stay short.
    // A skill of the owner's own may have none.
    const at = 'office/skills/' + skill + '/CRAFT.md', lore = existsSync(path(at)) ? read(at) : '', craft = lore.replace(/^# .*\n+/, '').trim()
    requireThat(!lore || lore.startsWith('# ') && craft.startsWith('- ') && craft.length <= 1600, 'Invalid craft for ' + id)
    return { id, role, manager, skill, route, model, tools, source, description, body, guide, lore, craft }
  })
  requireThat(all.length && new Set(all.map(a => a.skill)).size === all.length, 'Each agent needs a unique starter skill.')
  const byId = new Map(all.map(a => [a.id, a]))
  validateManagers(byId)
  return byId
}
function validateManagers(byId) {
  for (const a of byId.values()) {
    const seen = new Set([a.id])
    let boss = a.manager
    while (boss !== 'owner') {
      requireThat(byId.has(boss) && !seen.has(boss), 'Invalid reporting line for ' + a.id)
      seen.add(boss)
      boss = byId.get(boss).manager
    }
  }
}

export const profileFile = 'office/memory/private/profiles.json'
export const overrides = () => existsSync(path(profileFile)) ? json(profileFile) : {}

export function profile(a) {
  const { id, role:name, persona, manager, skill, route, tools:permissions, allowed, avatar, active } = a
  return { id, name, persona, manager, skill, route, modelId:a.modelId, permissions, allowed, budget:0, avatar, active }
}

export function team(saved = overrides(), base = baseTeam()) {
  requireThat(saved && typeof saved === 'object' && !Array.isArray(saved), 'Invalid profiles')
  const guides = new Map([...base.values()].map(a => [a.skill, a]))
  const routes = JSON.parse(read('office/routing.json'))
  const staff = new Map()
  for (const a of base.values()) {
    const persona = a.body.split('\n').find(row => row.startsWith('- Personality: '))?.slice(15).trim()
    staff.set(a.id, { ...a, modelId:'', allowed:a.tools, avatar:a.role.slice(0,1), active:true, persona:persona || a.description })
  }
  const keys = ['id','name','persona','manager','skill','route','permissions','budget','avatar','active']
  for (const [id, p] of Object.entries(saved)) {
    const a = staff.get(id)
    const modelId = p?.modelId === undefined ? '' : p.modelId
    requireThat(typeof modelId === 'string' && (!modelId ||
      (modelId.length <= 100 && /^[A-Za-z0-9][A-Za-z0-9._:/-]*(?: [A-Za-z0-9._:/-]+)*$/.test(modelId) &&
       !/(\.\.|\/\/|^[a-f0-9]{32,}$|(?:^|\/)(?:sk-|ghp_|github_pat_|xox[baprs]-|AIza|AKIA))/i.test(modelId))),
      'Invalid model ID')
    requireThat(a && p && Object.keys(p).length === keys.length + Number(Object.hasOwn(p,'modelId')) && keys.every(k => Object.hasOwn(p,k)) &&
      p.id === id && p.budget === 0 && typeof p.active === 'boolean' &&
      guides.has(p.skill) && typeof p.route === 'string' && Object.hasOwn(routes,p.route) &&
      Array.isArray(p.permissions) && p.permissions.every(tool => a.allowed.includes(tool)) &&
      new Set(p.permissions).size === p.permissions.length, 'Invalid profile')
    Object.assign(a, {
      role:line(p.name,'Name',80), persona:line(p.persona,'Persona',600), avatar:line(p.avatar,'Avatar',12),
      manager:slug(p.manager), skill:p.skill, guide:guides.get(p.skill).guide, craft:guides.get(p.skill).craft, route:p.route,
      modelId, tools:p.permissions, active:p.active
    })
  }
  validateManagers(staff)
  return staff
}
