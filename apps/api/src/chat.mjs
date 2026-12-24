// Office Antigravity integration v1
import { credentials } from './credentials.mjs'
import { registerProviderStatus } from './provider-status.mjs'
import {createGateway} from './provider-gateway.mjs'
import { textDispatcher } from './text-dispatch.mjs'
import {agyProvider,completeAgy} from './antigravity.mjs'
import {completeLocal} from './local-models.mjs'
import { claudeModel, completeClaude, workClaude } from './claude.mjs'
import { existsSync, mkdirSync } from 'node:fs'
import { change, json, path } from '../../../scripts/common.mjs'
import { team } from '../../../scripts/team.mjs'
import { board, validate } from '../../../scripts/workflow.mjs'

const adapters={claude:completeClaude,work:workClaude,antigravity:completeAgy,instinct:ask,local:completeLocal}
export const requestText=textDispatcher(adapters)
const gateways=new WeakMap()
export function gatewayFor(app){
  if(!gateways.has(app))gateways.set(app,createGateway(adapters))
  return gateways.get(app)
}
const endpoint = 'http://127.0.0.1:8000/v1/'
const directory = 'office/memory/private'

function status(id, prompt, lang) {
  const data = validate(board())
  const requested = prompt.match(/\b[PT]\d+\b/i)?.[0].toUpperCase()
  const tasks = data.tasks.filter(t => t.owner === id && (!requested || t.id === requested))
  const ar = lang === 'ar'
  if (!tasks.length) return ar ? 'مفيش مهام مطابقة مسندة للموظف ده.' : 'No matching assignments for this employee.'
  const labels = { doing:'قيد التنفيذ', todo:'مطلوب', waiting:'انتظار', done:'مكتمل', blocked:'متوقف على مهمة سابقة' }
  const done = new Set(data.tasks.filter(t => t.status === 'done').map(t => t.id))
  const order = ['doing','waiting','todo','done']
  const rows = tasks.sort((a,b) => order.indexOf(a.status) - order.indexOf(b.status)).slice(0,8).map(t => {
    const state = t.status === 'todo' && t.after.some(parent => !done.has(parent)) ? 'blocked' : t.status
    return t.id + ' · ' + (ar ? labels[state] : state) + ' · ' + t.title
  })
  return [(ar ? 'عدد المهام المسندة من اللوحة: ' : 'Board assignments: ') + tasks.length, ...rows].join('\n')
}

async function bounded(res) {
  if (!res.ok || res.redirected || !res.body) {
    await res.body?.cancel()
    throw Error()
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of res.body) {
    bytes += chunk.byteLength
    if (bytes > 32768) throw Error()
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export async function ask(transport, key, id, prompt, recheck, preserveWhitespace = false) {
  const headers = {}
  if (key) headers.Authorization = 'Bearer ' + key
  const models = await bounded(await transport(endpoint + 'models', {
    method:'GET', headers, redirect:'error', signal:AbortSignal.timeout(3000)
  }))
  if (!Array.isArray(models.data) || !models.data.some(m => m?.id === 'instinct')) throw Error()
  recheck()
  // A one-line live reply took 27.6 seconds. The wrapper waits 180 and the browser 145.
  const result = await bounded(await transport(endpoint + 'chat/completions', {
    method:'POST', headers:{ ...headers, 'Content-Type':'application/json' },
    redirect:'error', signal:AbortSignal.timeout(120000),
    body:JSON.stringify({ model:'instinct', stream:false, messages:[
      { role:'user', content:'Role: ' + id + '\n' + prompt }
    ] })
  }))
  const message = result.choices?.[0]?.message
  if (message?.role !== 'assistant' || message.tool_calls || message.function_call ||
      typeof message.content !== 'string' || message.content.length > 4000 || !message.content.trim()) throw Error()
  return preserveWhitespace ? message.content : message.content.trim()
}

export function registerChat(app, { check, text, now, transport, key, sensitive }) {
  const {request:requestText,snapshot,circuit}=gatewayFor(app)
  registerProviderStatus(app,{check,sensitive,transport,key,credentials,snapshot,circuit})
  const enabled = process.env.AI_COMPANY_ENABLE_INSTINCT === '1'
  let busy = false
  function channel(id) {
    const a = team().get(id)
    check(a, 404)
    check(a.active, 403)
    const instinct = enabled && a.route === 'instinct' && ['', 'instinct', 'instinct-tg/instinct'].includes(a.modelId)
    return { claude:claudeModel(a), instinct, modelId:a.modelId, file:directory + '/chat-' + a.id + '.json' }
  }
  app.get('/v1/chat/:id', req => {
    const { file, claude, instinct } = channel(req.params.id)
    const messages = existsSync(path(file)) ? json(file) : []
    check(!sensitive(JSON.stringify(messages)), 500)
    return { messages, instinct, claude, ...(agyProvider()?{antigravity:agyProvider()}:{}) }
  })
  app.post('/v1/chat/:id', async (req, reply) => {
    const { id } = req.params
    const { file, claude, instinct, modelId } = channel(id)
    const body = req.body
    check(body && Object.keys(body).length === (['claude','antigravity'].includes(body.mode) ? 5 : 4))
    const { lang, mode, consent } = body
    check(['ar','en'].includes(lang) && ['local','instinct','claude','antigravity'].includes(mode))
    check(consent === (mode !== 'local'), 403)
    const prompt = text(body.text,600)
    check(!sensitive(prompt) && !credentials.test(prompt))
    let answer
    if (mode === 'local') {
      answer = status(id, prompt, lang)
    } else {
      const google=mode==='antigravity'
      check(google ? !!body.modelId && body.modelId===agyProvider() : mode === 'claude' ? claude && body.modelId === claude : instinct, 403)
      check(!busy, 409)
      const recheck = () => {
        const current = channel(id)
        check(current.modelId === modelId && (google ? body.modelId===agyProvider() : mode === 'claude' ? current.claude === claude : current.instinct), 403)
      }
      busy = true
      try {
        answer = await requestText({provider:google?body.modelId:mode==='claude'?claude:'instinct',
          role:id,prompt,consent,recheck,transport,key,preserveWhitespace:false})
      }
      catch { recheck(); check(false, 502) }
      finally { busy = false }
      recheck()
    }
    check(!sensitive(answer) && !credentials.test(answer), 502)
    mkdirSync(path(directory), { recursive:true, mode:0o700 })
    const message = change(file, history => {
      const seq = (history.at(-1)?.seq ?? 0) + 1
      const pair = { seq, at:now(), mode, text:prompt, reply:answer }
      history.push(pair)
      if (history.length > 100) history.splice(0, history.length - 100)
      return pair
    }, [])
    return reply.code(201).send({ message })
  })
}
