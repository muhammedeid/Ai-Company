// Office Antigravity integration v1
// Words about running systems. A product can simply show them, such as a page that lists deployments, so the owner may mark them as a topic of one plan.
// Only words with one meaning belong here. "Recovery" can be a password, "integration" a payment gateway and "deploy_token" a secret, so they always count.
// The same goes for a pair such as "deploy key" or "production data", and for the Arabic words, which also mean publishing and productivity.
const operations=/\b(?:(?:deploy(?:s|ed|ing|ments?)?|rollback|infrastructure|ci\/cd)\b(?![\s-]+keys?\b)|production\b(?![\s-]+(?:keys?|data\w*|access|accounts?|users?)\b))/giu
// The hyphenated name of a service, such as checkout-api in a list of deployments. It names a program, not work on payments.
const services=/(?<![\w@./\\-])[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:api|service|svc|worker|gateway|queue|db|web|app|job|proxy|server|cron)(?![\w@/\\-]|[.:]\w)/giu
const found=(rule,text)=>[...new Set((text.normalize('NFKC').match(rule)??[]).map(word=>word.toLowerCase()))]
export const topicsIn=text=>found(operations,text)
export const servicesIn=text=>found(services,text).filter(name=>name.length<=40)
// How the rules read a text: without Arabic vowel marks, stretched letters and invisible direction marks. People never see this copy.
export const readable=text=>String(text).normalize('NFKC').replace(/[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu,'').replace(/[^\S\n]+/gu,' ')
// The text without the words that the owner called a topic of the product. Every other word still counts.
export function without(text,topics){
  const full=readable(text),drop=word=>topics.includes(word.toLowerCase())?' ':word
  return topics?.length?full.replace(services,drop).replace(operations,drop):full
}

// Local policy only. A route describes an intended use, not a benchmark or a price.
export function classify(task){
  const text=without([task.title,task.acceptance].join(' '),task.topics)
  if(['security-engineer','software-architect','cto'].includes(task.owner) ||
    /\b(security|architecture|threat|oauth|rbac|authentication|authorization|credentials?|secrets?|encryption|production|destructive|data loss)\b|أمن|امن المعلومات|حماية|مصادقة|تشفير|صلاحيات|معمار|إنتاج|انتاج/i.test(text))return 'critical'
  // Keep explicitly private tasks off the shared bot, even for routine roles.
  if (/\b(confidential|private|internal[- ]only|personally identifiable|pii|customer data)\b|(?:^|[^\p{L}])(?:ال)?(?:سري(?:ة|ه)?|خاص(?:ة|ه)?|داخلي فقط|بيانات العملاء)(?!\p{L})/iu.test(text)) return 'sensitive'
  if(['devops-engineer','database-engineer','code-reviewer'].includes(task.owner) ||
    /\b(migrations?|deploy\w*|rollback|recovery|permissions?|payments?|infrastructure|integration|schema|privacy|tokens?|passwords?|ci\/cd)\b|ترحيل|استرجاع|نشر|تكامل|خصوصية|الدفع/i.test(text))return 'sensitive'
  if(['business-analyst','project-manager','ui-ux-designer'].includes(task.owner) ||
    /\b(requirements?|srs|scope|design|strategy|decisions?)\b|متطلبات|تصميم|تحليل/i.test(text))return 'planning'
  // Implementation titles keep their tier when acceptance mentions test fixtures.
  if(['frontend-developer','backend-developer'].includes(task.owner) &&
    /^(?:implement|build|develop)\s+(?:the\s+|a\s+|an\s+)?(?:react\s+|asp\.net(?:\s+core)?(?:\s+\d+(?:\.\d+)?)?\s+)?(?:frontend|backend|web api|dashboard|application)\b|^(?:تنفيذ|تطوير|بناء)\s+(?:ال)?(?:واجهة|واجهات|تطبيق|خدمة)(?:\s|$)/i.test(String(task.title??'').normalize('NFKC').trim()))return 'implementation'
  if(['technical-writer','qa-engineer'].includes(task.owner) ||
    /\b(docs?|readme|formatting|typos?|fixtures?|mock data|unit tests?|css|copywriting)\b|توثيق|تنسيق|اختبارات الوحدة/i.test(text))return 'routine'
  return 'implementation'
}

export function decide(task,providers,options,used){
  const tier=classify(task)
  const has=model=>providers.includes(model)
  // A topic is the owner's word for this company only, so it never opens the shared bot.
  const shared=options.shared && has('instinct') && !task.topics?.length
  // A mandate may name the owner's local model for this ordinary work instead.
  const google=options.antigravity===true&&(options.helper||providers.find(p=>p.startsWith('agy:')))
  let provider
  if(tier==='critical'&&options.opus&&has('opus'))provider='opus'
  else if(options.antigravity===true&&['planning','routine'].includes(tier))provider=google||'antigravity'
  else if(shared&&['routine','implementation'].includes(tier))provider='instinct'
  else if(tier==='routine'&&has('haiku'))provider='haiku'
  else provider='sonnet'
  const hold=!has(provider)?'provider':provider!=='instinct'&&provider!==google&&used>=options.claudeLimit?'budget':''
  return {tier,provider,hold}
}
