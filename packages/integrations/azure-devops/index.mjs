import { approvalDigest, consumeGrant } from '../../approvals/gate.mjs'

// Offline contracts only. No HTTP client, credentials or default destination.
const versions = new Map([['2019','5.0'],['2020','6.0'],['2022','7.0']])
function required(ok, message) {
  if (!ok) throw new Error(message)
}
function segment(value) {
  required(typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,127}$/.test(value) &&
    !/[ .]$/.test(value), 'Invalid destination or identifier')
  return encodeURIComponent(value)
}
function branch(value) {
  required(typeof value === 'string', 'Invalid branch')
  const name = value.replace(/^refs\/heads\//,'')
  required(!name.startsWith('refs/') && !name.includes('..') && name.split('/').every(part =>
    /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part) && !/\.lock$|\.$/.test(part)), 'Invalid branch')
  return 'refs/heads/' + name
}

export function preview(mapping, event) {
  const {server, version, apiVersion, collection, project, repo, projectId} = mapping
  required(versions.has(version) && versions.get(version) === apiVersion, 'Unknown API version')
  const url = new URL(server)
  required(['http:','https:'].includes(url.protocol) && server === url.origin, 'Expected server origin')
  const base = server + '/' + segment(collection) + '/' + segment(project)
  const destination = base + '/_git/' + segment(repo)
  const {title, correlation, revision, operation} = event
  segment(projectId)
  segment(correlation)
  required(Number.isSafeInteger(revision) && revision > 0, 'Invalid revision')
  required(typeof title === 'string' && title.trim() && title.length <= 255 && !/[\x00-\x1f]/.test(title), 'Invalid title')
  let endpoint, body, type
  if (operation === 'create-work-item') {
    required(['Task','Bug','Product Backlog Item'].includes(event.type), 'Unknown work item type')
    endpoint = base + '/_apis/wit/workitems/$' + segment(event.type)
    type = 'application/json-patch+json'
    body = [{op:'add',path:'/fields/System.Title',value:title}]
  } else {
    required(operation === 'create-pr', 'Unknown operation')
    endpoint = base + '/_apis/git/repositories/' + segment(repo) + '/pullrequests'
    type = 'application/json'
    body = {title,sourceRefName:branch(event.source),targetRefName:branch(event.target)}
    required(body.sourceRefName !== body.targetRefName, 'Same branch')
  }
  const request = {method:'POST',url:endpoint+'?api-version='+apiVersion,type,body}
  return {projectId,destination,operation,revision:String(revision),ceiling:0,cost:0,
    content:JSON.stringify({version,correlation,request})}
}

// The trusted coordinator provides the mapping, identity, store and mock.
// Reserve before handing control to the mock. An ambiguous result stays pending.
export async function simulate({db,mapping,event,actor,grantId,mock,now}) {
  const terms = preview(mapping,event)
  required(typeof mock === 'function','Mock required')
  const {correlation,request} = JSON.parse(terms.content)
  const digest = approvalDigest(terms)
  required(db.prepare('SELECT revision FROM projects WHERE id=?').get(terms.projectId)?.revision ===
    Number(terms.revision), 'Stale project revision')
  // Work items belong to a project even when its selected repository changes.
  // The grant remains bound to the exact repo in terms.destination.
  const scope = terms.operation === 'create-work-item'
    ? terms.destination.split('/_git/')[0] : terms.destination
  const key = [scope,correlation]
  const find = db.prepare("SELECT remote_ref FROM links WHERE provider='azure-devops' AND destination=? AND correlation=?")
  const previous = find.get(...key)
  if (previous) {
    const saved = JSON.parse(previous.remote_ref)
    required(saved.projectId === terms.projectId && saved.digest === digest, 'Correlation conflict')
    return {status:saved.id ? 'duplicate' : 'reconcile',id:saved.id}
  }
  required(consumeGrant(db,grantId,{...terms,actor},{now}), 'Approval required')
  const ref = {projectId:terms.projectId,digest}
  const pending = JSON.stringify(ref)
  const reserved = db.prepare("INSERT INTO links VALUES ('azure-devops',?,?,?,?) ON CONFLICT DO NOTHING")
    .run(...key,pending,Number(terms.revision))
  required(reserved.changes === 1,'Concurrent request')
  const reply = await mock(request,correlation)
  const id = terms.operation === 'create-pr' ? reply?.pullRequestId : reply?.id
  required(Number.isSafeInteger(id) && id > 0,'Reconcile uncertain result')
  const updated = db.prepare("UPDATE links SET remote_ref=? WHERE provider='azure-devops' AND destination=? AND correlation=? AND remote_ref=?")
    .run(JSON.stringify({...ref,id}),...key,pending)
  required(updated.changes === 1,'Reservation changed')
  return {status:'simulated',id}
}
