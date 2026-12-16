import { approvalDigest, consumeGrant } from '../../approvals/gate.mjs'

const mocks = new WeakSet()
const id = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/
const sha = /^[a-f0-9]{40}$/
const repo = /^mock-repo-[1-9]\d{0,11}$/
const branch = /^(?!.*\.\.)(?!.*\.lock(?:\/|$))[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/
const matches = (re, s) => typeof s === 'string' && re.test(s)
const validBranch = s => matches(branch,s) && s.length <= 128 && !s.endsWith('.') && !s.startsWith('refs/')

export function preview({actor,projectId,repositoryId,correlation,revision,kind,title,head,base,headSha,baseSha}) {
  const pr = kind === 'pr'
  if (![actor,projectId,correlation].every(s=>matches(id,s)) || !matches(repo,repositoryId) ||
      !Number.isSafeInteger(revision) || revision < 1 || (!pr && kind !== 'issue') ||
      typeof title !== 'string' || !title.trim() || title.length > 200 || !title.isWellFormed() ||
      /[\x00-\x1f\x7f]/.test(title)) throw Error('Invalid GitHub fixture')
  if (pr ? !validBranch(head) || !validBranch(base) || head === base || !matches(sha,headSha) || !matches(sha,baseSha)
         : [head,base,headSha,baseSha].some(v=>v!==undefined)) throw Error('Invalid branch metadata')
  const content = JSON.stringify({kind,repositoryId,correlation,title,head,base,headSha,baseSha})
  return Object.freeze({actor,projectId,destination:'mock://github/'+repositoryId,
    operation:pr?'create-pr':'create-work-item',revision:String(revision),content,ceiling:0,cost:0})
}

// Only synthetic IDs and in-memory operations. There is no HTTP adapter.
export function mockRepository(repositoryId, branches={}) {
  if (!matches(repo,repositoryId)) throw Error('Invalid repository')
  const refs = new Map(Object.entries(branches))
  const created = new Map()
  const transport = Object.freeze({
    repositoryId, refs, count:()=>created.size,
    find:key=>created.get(key),
    create(key,digest,timeout) {
      if (created.has(key)) throw Error('Duplicate request')
      const receipt = Object.freeze({digest,ref:repositoryId+'#'+(created.size+1)})
      created.set(key,receipt)
      if (timeout) throw Error('Simulated timeout')
      return receipt
    }
  })
  mocks.add(transport)
  return transport
}

// Reconciliation reads only. A lost response never authorizes another creation.
export function simulate(db,input,{transport,grantId,now,timeoutAfterCreate=false}) {
  if (!mocks.has(transport)) throw Error('Mock required')
  const terms = preview(input)
  const {repositoryId,correlation,kind,head,headSha,base,baseSha} = JSON.parse(terms.content)
  if (repositoryId !== transport.repositoryId) throw Error('Wrong repository')
  const revision = Number(terms.revision)
  if (db.prepare('SELECT revision FROM projects WHERE id=?').get(terms.projectId)?.revision !== revision)
    throw Error('Stale project')
  const key = [terms.projectId,correlation].join(':')
  const digest = approvalDigest(terms)
  const pending = 'pending:'+digest
  const args = [terms.destination,key]
  const row = db.prepare("SELECT * FROM links WHERE provider='github' AND destination=? AND correlation=?").get(...args)
  let receipt
  if (row) {
    receipt = transport.find(key)
    if (row.last_revision !== revision || (receipt && receipt.digest !== digest) ||
        (row.remote_ref !== pending && row.remote_ref !== receipt?.ref)) throw Error('Correlation conflict')
    if (!receipt) throw Error('Unresolved creation')
    if (row.remote_ref === receipt.ref) return receipt.ref
  } else {
    if (kind === 'pr' && (transport.refs.get(head)!==headSha || transport.refs.get(base)!==baseSha))
      throw Error('Stale branch')
    if (!consumeGrant(db,grantId,terms,{now})) throw Error('Approval required')
    db.prepare("INSERT INTO links(provider,destination,correlation,remote_ref,last_revision) VALUES ('github',?,?,?,?)")
      .run(...args,pending,revision)
    receipt = transport.create(key,digest,timeoutAfterCreate)
  }
  const update = db.prepare("UPDATE links SET remote_ref=? WHERE provider='github' AND destination=? AND correlation=? AND remote_ref=?")
  if (update.run(receipt.ref,...args,pending).changes !== 1) throw Error('Stale receipt')
  return receipt.ref
}
