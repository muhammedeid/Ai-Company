// Office Antigravity integration v1
// Words about running systems. A product can simply show them, such as a page that lists deployments, so the owner may mark them as a topic of one plan.
// Only words with one meaning belong here. "Recovery" can be a password, "integration" a payment gateway and "deploy_token" a secret, so they always count.
// The same goes for a pair such as "deploy key" or "production data", and for the Arabic words, which also mean publishing and productivity.
const operations=/\b(?:(?:deploy(?:s|ed|ing|ments?)?|rollback|infrastructure|ci\/cd)\b(?![\s-]+keys?\b)|production\b(?![\s-]+(?:keys?|data\w*|access|accounts?|users?)\b))/giu
export const topicsIn=text=>[...new Set((text.normalize('NFKC').match(operations)??[]).map(word=>word.toLowerCase()))]

// Local policy only. A route describes an intended use, not a benchmark or a price.
export function classify(task){
  const full=[task.title,task.acceptance].join(' ').normalize('NFKC')
  const text=task.topics?.length?full.replace(operations,word=>task.topics.includes(word.toLowerCase())?' ':word):full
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
