const scopes = {
  company: [],
  project: ['project'],
  employee: ['project', 'role'],
  task: ['project', 'role', 'task']
}

function exact(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k))
}

function identifier(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]+$/.test(value)
}

function date(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

function active(c, day) {
  return exact(c, ['source', 'approvedBy', 'approvedOn', 'expiresOn', 'deleteApproval']) &&
    identifier(c.source) && identifier(c.approvedBy) && c.deleteApproval === 'pending' &&
    date(c.approvedOn) && date(c.expiresOn) && c.approvedOn <= day && day < c.expiresOn
}

function eligible(row, query) {
  if (typeof row?.scope !== 'string' || !Object.hasOwn(scopes, row.scope)) return false
  const match = scopes[row.scope]
  const fields = ['id', 'scope', 'summary', 'priority', 'approved', ...match]
  if (Object.hasOwn(row, 'correction')) {
    if (row.scope === 'company' || !active(row.correction, query.asOf)) return false
    fields.push('correction')
  }
  return exact(row, fields) && identifier(row.id) && row.approved === true &&
    Number.isSafeInteger(row.priority) && match.every(key => row[key] === query[key]) &&
    typeof row.summary === 'string' && row.summary.trim().length > 0 &&
    !/[\x00-\x1f\x7f\u2028\u2029]/.test(row.summary)
}

// The coordinator authenticates policy, reviews summaries and authorizes the query.
export function select(records, query) {
  if (!Array.isArray(records) || !exact(query, [...scopes.task, 'asOf', 'maxChars']) ||
      !scopes.task.every(key => identifier(query[key])) || !date(query.asOf) ||
      !Number.isSafeInteger(query.maxChars) || query.maxChars < 0) {
    throw new TypeError('Invalid memory request')
  }

  const policy = []
  const optional = []
  const ids = new Set()
  for (const row of records) {
    const mandatory = row?.scope === 'company'
    if (!eligible(row, query)) {
      if (mandatory) throw new TypeError('Invalid company constraint')
      continue
    }
    if (ids.has(row.id)) throw new TypeError('Duplicate memory ID')
    ids.add(row.id)
    ;(mandatory ? policy : optional).push(row)
  }
  if (!policy.length) throw new TypeError('Missing company constraints')

  const rank = (a, b) => b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const lines = []
  let remaining = query.maxChars
  for (const row of policy.sort(rank).concat(optional.sort(rank))) {
    remaining -= row.summary.length + Number(lines.length > 0)
    if (remaining < 0) {
      if (row.scope === 'company') throw new RangeError('Company constraints exceed budget')
      break
    }
    lines.push(row.summary)
  }
  return { summary: lines.join('\n'), omitted: ids.size - lines.length }
}
