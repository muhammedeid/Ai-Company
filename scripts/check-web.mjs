import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync, readFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { path } from './common.mjs'

if (process.platform !== 'linux' || process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.RUNNER_ENVIRONMENT !== 'github-hosted') throw Error('Requires hosted Linux CI')

// The copy has its own CLI root and synthetic state. Never open the checkout's board.
const dir = mkdtempSync(path('web-check-'))
async function fixture() {
  for (const item of ['apps/api/src', 'scripts', 'office/agents', 'office/skills',
    'office/routing.json', 'office/templates']) {
    cpSync(path(item), join(dir, item), { recursive:true })
  }
  mkdirSync(join(dir, 'office/board'))
  writeFileSync(join(dir, 'office/company.json'), JSON.stringify({
    name:'AI Company', maxConcurrentTasks:2, automaticProviderCalls:false, extraSpendLimit:0
  }))
  writeFileSync(join(dir, 'office/board/tasks.json'), JSON.stringify({
    version:1, projects:[], tasks:[]
  }))
  const load = file => import(pathToFileURL(join(dir, file)).href)
  const workflow = await load('scripts/workflow.mjs')
  workflow.initializeWorkspace()
  workflow.charter('demo', 'web', 'Design an offline workspace', false)
  workflow.setTask('T001', 'doing')
  workflow.setTask('T001', 'done', 'Scope approved')
  workflow.setTask('T002', 'doing')
  const sample = workflow.addTask('backend-developer','Return ready in the status module','demo')
  workflow.setTask(sample.id,'doing')
  workflow.setTask('T004', 'waiting', 'Awaiting design review')
  // A fixed test double exercises stdin and role routing without using a subscription.
  const cli = join(dir,'claude')
  writeFileSync(cli,`#!/bin/sh
set -eu
if [ "$1" = auth ]; then
  echo '{"loggedIn":true,"authMethod":"claude.ai"}'
  exit 0
fi
[ "$1" = -p ]
case "$(/bin/cat)" in
  'Role: ui-ux-designer'*) result='The mockup is ready for frontend review.' ;;
  'Role: business-analyst'*) result='Which users and acceptance criteria matter?' ;;
  *devops-engineer*) result='**Windows Server 2022** ${'مراجعة النشر '.repeat(51)}Prepare a staging pipeline and verify health.' ;;
  *ui-ux-designer*) result='The mockup is ready for frontend review.' ;;
  *offline-test*) exit 1 ;;
  *code-reviewer*) result="Review fixture confirms the return value." ;;
  *backend-developer*) result="export const status = 'ready'" ;;
  *) exit 1 ;;
esac
printf '{"type":"result","subtype":"success","is_error":false,"result":"%s"}' "$result"
`, { mode:0o700 })
  process.env.AI_COMPANY_ENABLE_CLAUDE = '1'
  process.env.AI_COMPANY_CLAUDE_PATH = cli
  delete process.env.AI_COMPANY_ENABLE_INSTINCT
  const { buildOffice } = await load('apps/api/src/office.mjs')
  let code
  const app = buildOffice({ dist:path('apps/web/dist'), showCode:value => { code = value } })
  await app.listen({ host:'127.0.0.1', port:4317 })
  return { app, code, board:workflow.board, sample, set:workflow.setTask, add:workflow.addTask }
}

// Exchange null-delimited CDP messages on inherited pipes, without a debug port.
// Never propagate command arguments or browser exceptions into CI output.
function protocol(child) {
  let id = 0
  let buffer = ''
  const pending = new Map()
  child.stdio[4].setEncoding('utf8').on('data', data => {
    const frames = (buffer + data).split('\0')
    buffer = frames.pop()
    for (const frame of frames) {
      const msg = JSON.parse(frame)
      pending.get(msg.id)?.(msg)
    }
  })
  child.stdio[3].on('error', () => {})
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const key = ++id
    const timer = setTimeout(() => {
      pending.delete(key)
      reject(Error('Chrome timeout ' + method))
    }, 30000)
    pending.set(key, msg => {
      clearTimeout(timer)
      pending.delete(key)
      if (msg.error || msg.result?.exceptionDetails) reject(Error('Chrome failed ' + method))
      else resolve(msg.result)
    })
    child.stdio[3].write(JSON.stringify({ id:key, method, params, sessionId }) + '\0')
  })
}

async function check(child, { code, board, sample, set, add }) {
  const send = protocol(child)
  const { targetId } = await send('Target.createTarget', { url:'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten:true })
  const page = (method, params) => send(method, params, sessionId)
  const evaluate = async expression => {
    const { result } = await page('Runtime.evaluate', {
      expression:'(() => { const el = id => document.querySelector("[data-testid=" + id + "]"); return (' + expression + ') })()',
      returnByValue:true
    })
    return result.value
  }
  const wait = async (label, expression) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression).catch(()=>{throw Error('Browser evaluation failed at '+label)})) return
      await sleep(60)
    }
    throw Error('Web check failed at ' + label)
  }
  const click = async id => {
    await wait(id, `(() => {
      const button = el("${id}")
      if (!button || button.matches(":disabled")) return false
      button.click()
      return true
    })()`)
  }
  // Board, rooms and approvals are views inside the Projects section.
  const view = async id => {
    if (!await evaluate(`!!el("${id}")`)) await click('work')
    await click(id)
  }
  const fill = async (id, value) => {
    await wait(id, `(() => {
      const input = el("${id}")
      if (!input || input.matches(":disabled")) return false
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set.call(input, ${JSON.stringify(value)})
      input.dispatchEvent(new Event(input.tagName === "SELECT" ? "change" : "input", { bubbles:true }))
      return true
    })()`)
  }
  const viewport = async (width,height=840) => {
    await page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile:width < 500 })
    await sleep(250)
    await wait('layout ' + width + ' x ' + height, `innerWidth === ${width} && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)`)
  }
  // Check real hit targets, including fixed navigation and narrow landscape views.
  const navFits = async () => {
    await wait('reachable navigation',`['home','work','team','settings'].every(id=>{
      const button=el(id)
      if(!button)return false
      const r=button.getBoundingClientRect()
      return r.width>=42 && r.height>=42 && r.left>=0 && r.right<=innerWidth &&
        r.top>=0 && r.bottom<=innerHeight && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })`)
  }
  const shot = async (name, safe) => {
    if (process.env.VISUAL_CHECK !== '1') return
    await wait('safe screenshot', safe)
    const { data } = await page('Page.captureScreenshot', { format:'jpeg', quality:55 })
    for (let i = 0; i < data.length; i += 2000) console.log('SHOT ' + name + ' ' + data.slice(i, i + 2000))
  }
  await page('Page.enable')
  await page('Page.addScriptToEvaluateOnNewDocument',{source:`window.officeCsp=[];addEventListener('securitypolicyviolation',e=>window.officeCsp.push([e.effectiveDirective,e.sample,e.target?.tagName,e.target?.className?.toString(),e.lineNumber,e.columnNumber]))`})
  await page('Page.navigate', { url:'http://127.0.0.1:4317/' })
  await wait('login', '!!el("code")')
  await wait('CSP listener ready','Array.isArray(window.officeCsp)')
  await viewport(320,640)
  await viewport(768,1024)
  await viewport(1360)
  await shot('login','el("code")?.value===""')
  await fill('code', code)
  await click('unlock')
  await wait('home shows one next step','!el("code") && !!el("home-next") && document.querySelectorAll("[data-testid=home-next]").length===1')
  for (const direction of ['rtl','ltr']) {
    await wait('home direction ' + direction, `document.documentElement.dir === "${direction}"`)
    for (const [width,height] of [[320,640],[390,844],[768,1024],[1360,840]]) {
      await viewport(width,height)
      await navFits()
      await wait('office is one whole picture in a straight even frame', `(() => {
        const stage=document.querySelector('.world-stage'), canvas=el('world-canvas')
        if(!stage||!canvas||el('world').dataset.state!=='ready')return false
        const o=stage.getBoundingClientRect(), i=canvas.getBoundingClientRect(), style=getComputedStyle(stage)
        const gaps=[i.left-o.left,o.right-i.right,i.top-o.top,o.bottom-i.bottom]
        return style.borderRadius==='0px' && Math.min(...gaps)>=3 && Math.max(...gaps)-Math.min(...gaps)<1 &&
          i.width>200 && i.height>200 && o.left>=0 && o.right<=innerWidth+1
      })()`)
      await wait('office labels stay inside', `(() => {
        const o=document.querySelector('.world-stage').getBoundingClientRect()
        const list=[...document.querySelectorAll('.world-place')].filter(e=>getComputedStyle(e).visibility==='visible')
        return list.length>=3 && list.every(e=>{const r=e.getBoundingClientRect();return r.left>=o.left&&r.right<=o.right})
      })()`)
      await wait('home content fits', `[...document.querySelectorAll('.home-lead,.home-list')].every(e=>e.scrollWidth<=e.clientWidth+1)`)
    }
    await click('lang')
  }
  // A blank picture compresses to a few kilobytes.
  const area=JSON.parse(await evaluate('(()=>{const r=el("world-canvas").getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top+scrollY,width:r.width,height:r.height,scale:1})})()'))
  const picture=await page('Page.captureScreenshot',{format:'png',clip:area})
  if(Buffer.from(picture.data,'base64').length<60_000)throw Error('The office picture is empty')
  await click('world-business-analyst')
  await wait('office person card','el("world-card")?.textContent.includes("Salma") && !!el("world-open") && !!el("world-chat")')
  await click('world-close')
  await click('world-motion')
  await wait('motion paused','el("world-motion").getAttribute("aria-pressed")==="true"')
  await click('world-motion')
  await click('world-view-owner')
  await wait('office place','el("world-view-owner").getAttribute("aria-pressed")==="true"')
  await click('world-business-analyst')
  await evaluate('(()=>{el("world-close").focus();el("world-close").click()})()')
  await wait('closing the card returns focus','!el("world-card") && document.activeElement===el("world-business-analyst")')
  await click('world-business-analyst')
  await click('world-chat')
  await wait('office person opens their chat','el("floor-active")?.textContent.includes("Salma")')
  await viewport(390,844)
  await click('home')
  await click('world-business-analyst')
  await click('world-chat')
  await wait('phone goes to the chat','document.activeElement.id==="office-conversation" && (scrollY+innerHeight>=document.documentElement.scrollHeight-2 || document.activeElement.getBoundingClientRect().top<innerHeight/2)')
  await viewport(1360)
  // Without 3D support the page keeps a picture and every action.
  await evaluate(`(()=>{const c=HTMLCanvasElement.prototype;c.saved=c.getContext;c.getContext=function(kind,...rest){return /webgl/.test(kind)?null:c.saved.call(this,kind,...rest)}})()`)
  await click('home')
  await wait('home works without 3D','!!document.querySelector(".home-scene") && !el("world") && !!el("home-next")')
  await evaluate('(()=>{const c=HTMLCanvasElement.prototype;c.getContext=c.saved})()')
  await click('work')
  const unlocked = '!el("code") && !!el("board") && !!el("task-T002")'
  await wait('board', unlocked)
  await wait('Arabic', 'document.documentElement.dir === "rtl"')
  await viewport(1440,900)
  await navFits()
  await shot('dashboard',unlocked)
  for(const [width,height] of [[1280,800],[1024,768],[851,768],[820,390],[768,1024],[430,932],[390,844],[360,800],[320,640]]){
    await viewport(width,height)
    await navFits()
    if(width===390)await shot('mobile',unlocked)
  }
  await fill('query','T002')
  await wait('matching task only','!!el("task-T002") && !el("task-T001")')
  await fill('query','')
  await fill('stage','done')
  await wait('completed tasks','!!el("task-T001") && !el("task-T002")')
  await fill('stage','all')
  await wait('all stages',unlocked)
  await evaluate(`document.querySelector('.board-hero select option:checked').textContent='project-with-a-very-long-name-for-small-screens'`)
  await viewport(320,640)
  await wait('long project name fits',`(r=>r.left>=0&&r.right<=innerWidth)(el('project-filter').getBoundingClientRect())`)
  await evaluate(`document.querySelector('.board-hero select option:checked').textContent='demo'`)
  await click('lang')
  await wait('English', 'document.documentElement.dir === "ltr"')
  await navFits()
  await viewport(768,1024)
  await shot('tablet',unlocked)
  await viewport(360)
  await navFits()
  await click('lang')
  await wait('Arabic', 'document.documentElement.dir === "rtl"')
  const theme = 'document.documentElement.dataset.theme'
  const before = await evaluate(theme)
  await click('theme')
  await wait('theme', theme + ' === "' + (before === 'dark' ? 'light' : 'dark') + '"')
  await viewport(1360)
  await shot('night',unlocked)
  await click('nav-planner')
  await click('new-project')
  await wait('dialog', '!!document.querySelector("dialog[open]")')
  await viewport(320,640)
  await viewport(1360)
  for (const type of ['keyDown', 'keyUp']) {
    await page('Input.dispatchKeyEvent', { type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27 })
  }
  await wait('escape', '!document.querySelector("dialog[open]")')
  await click('new-project')
  await fill('project-id', 'demo')
  await fill('template', 'api')
  await fill('brief', 'Build an offline catalog')
  if (await evaluate('!el("preview").disabled')) {
    await click('preview')
    await wait('duplicate project', '!!el("error") && (!el("create") || el("create").disabled)')
  }
  await fill('project-id', 'catalog')
  await click('preview')
  await wait('plan', '!!el("plan")?.textContent.trim()')
  if (board().projects.length !== 1) throw Error('Preview mutated the board')
  await click('create')
  await wait('project created', 'el("project-filter")?.value === "catalog"')
  const tasks = board().tasks.filter(t => t.project === 'catalog')
  if (tasks.length !== 9 || tasks[1].after[0] !== tasks[0].id) throw Error('Unexpected project tasks')
  await click('task-' + tasks[1].id)
  await wait('task details', '!!el("status")')
  await wait('dependency block', 'el("status").disabled || !el("status").querySelector("option[value=doing]:enabled")')
  for (const type of ['keyDown', 'keyUp']) {
    await page('Input.dispatchKeyEvent', { type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27 })
  }
  await wait('close detail', '!document.querySelector("dialog[open]")')
  await click('team')
  await wait('floor loaded', '!!el("floor-business-analyst") && !!el("chat-input")')
  await click('floor-business-analyst')
  await wait('selected desk', 'el("floor-active")?.textContent.includes("Salma")')
  await viewport(1360)
  await shot('office', '!el("code") && !!el("floor-active")')
  await viewport(360)
  await viewport(768,1024)
  await viewport(320,640)
  await viewport(390,844)
  await wait('legible status labels',`[...document.querySelectorAll('.station-label .presence')].every(s=>getComputedStyle(s).color===getComputedStyle(s.parentElement).color || s.closest('[aria-pressed=true]'))`)
  await shot('phone', '!el("code") && !!el("floor-active")')
  await click('floor-business-analyst')
  await wait('mobile chat focus','document.activeElement.id==="office-conversation"')
  await click('return-desks')
  await wait('back to selected desk','document.activeElement===el("floor-business-analyst")')
  await viewport(1360)
  await click('floor-next')
  await wait('next room','!el("floor-business-analyst")')
  await click('floor-prev')
  await wait('previous room','!!el("floor-business-analyst")')
  await click('view-cards')
  const profileFits = async (full=false) => {
    await wait('profile scroll containment',`(() => {
      const dialog=document.querySelector("dialog[open]")
      const body=dialog?.querySelector(".profile-body")
      const save=dialog?.querySelector("footer .primary")?.getBoundingClientRect()
      const close=dialog?.querySelector("header button")?.getBoundingClientRect()
      return body && body.clientHeight>64 && dialog.scrollHeight<=dialog.clientHeight+1 &&
        body.scrollWidth<=body.clientWidth+1 && close?.top>=0 && save?.bottom<=innerHeight &&
        save.top>=body.getBoundingClientRect().bottom-1 && (!${full} || body.scrollHeight<=body.clientHeight+1)
    })()`)
  }
  await click('theme')
  const checkScroll = async (direction,person) => {
    await click('edit-'+person)
    await viewport(960,390)
    await profileFits()
    const body = 'document.querySelector(".profile-body")'
    await wait('real profile overflow '+direction,`${body}.scrollHeight > ${body}.clientHeight + 16 && getComputedStyle(${body}).direction === "${direction}"`)
    await wait('custom scrollbar '+direction,`getComputedStyle(${body},"::-webkit-scrollbar-button").display==="none" && getComputedStyle(${body},"::-webkit-scrollbar-thumb").borderTopLeftRadius!=="0px" && getComputedStyle(${body}).scrollbarWidth==="auto"`)
    await evaluate(`${body}.scrollTop=12`)
    await wait('scroll profile '+direction,`${body}.scrollTop>0 && document.querySelector('dialog[open]').scrollTop===0`)
    await shot('scroll-'+direction,'!!el("profile-name") && !el("code")')
    await evaluate(`${body}.scrollTop=${body}.scrollHeight`)
    await wait('end of profile '+direction,`Math.abs(${body}.scrollHeight-${body}.clientHeight-${body}.scrollTop)<2`)
    await profileFits()
    await dismiss()
  }
  await click('lang')
  await checkScroll('ltr','business-analyst')
  await click('lang')
  await click('edit-code-reviewer')
  await viewport(1918,853)
  await shot('profile','!!el("profile-name") && !el("code")')
  await profileFits(true)
  await click('profile-tab-work')
  await shot('profilework','!!el("profile-modelId") && !el("code")')
  await profileFits(true)
  await click('profile-tab-access')
  await shot('profileaccess','!!el("profile-active") && !el("code")')
  await profileFits(true)
  await viewport(390,844)
  await profileFits()
  await shot('profilephone','!!el("profile-active") && !el("code")')
  await viewport(820,390)
  await profileFits()
  await dismiss()
  await click('theme')
  await checkScroll('rtl','code-reviewer')
  await click('edit-qa-engineer')
  await viewport(320,640)
  await profileFits()
  await viewport(390,844)
  await shot('profiledark','!!el("profile-name") && !el("code")')
  await viewport(1360)
  await fill('profile-name', 'Sample Reviewer')
  await click('profile-tab-access')
  await click('profile-tab-identity')
  await wait('preserved profile draft','el("profile-name").value==="Sample Reviewer"')
  await click('profile-tab-work')
  await fill('profile-modelId', 'review-demo-v1')
  await click('profile-preview')
  await wait('profile preview', '!!el("profile-plan")')
  await profileFits()
  await click('profile-save')
  await wait('profile saved', '!document.querySelector("dialog[open]") && el("edit-qa-engineer")?.closest("article").textContent.includes("Sample Reviewer")')
  async function dismiss() {
    for (const type of ['keyDown','keyUp']) {
      await page('Input.dispatchKeyEvent', { type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27 })
    }
    await wait('close office dialog', '!document.querySelector("dialog[open]")')
  }
  await click('edit-qa-engineer')
  await click('profile-tab-work')
  await wait('model retained', 'el("profile-modelId")?.value === "review-demo-v1"')
  await dismiss()
  await fill('office-search', 'Sample Reviewer')
  await wait('staff filter', '!!el("desk-qa-engineer") && !el("desk-cto")')
  await fill('office-search','')
  await click('photo-qa-engineer')
  await wait('photo input','!!el("photo-file")')
  await evaluate(`(() => {
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=180
    canvas.getContext('2d').fillRect(0,0,180,180)
    canvas.toBlob(blob=>{
      const dt=new DataTransfer()
      dt.items.add(new File([blob],'sample.png',{type:'image/png'}))
      const input=el('photo-file')
      input.files=dt.files
      input.dispatchEvent(new Event('change',{bubbles:true}))
    })
  })()`)
  await fill('photo-zoom','2')
  await fill('photo-x','15')
  await fill('photo-y','-20')
  await click('photo-save')
  await wait('photo on desk','!!el("desk-qa-engineer")?.querySelector("canvas.office-photo") && !document.querySelector("dialog[open]")')
  await fill('office-search', 'Sample Reviewer')
  await click('view-floor')
  await wait('saved picture replaces the pixel head in a square frame',`(() => {
    const sprite=el('floor-qa-engineer')?.querySelector('.sprite')
    const frame=sprite?.querySelector('canvas.office-photo')
    return !!frame && !sprite.querySelector('.pixel-head') && getComputedStyle(frame).borderRadius==='0px'
  })()`)
  await click('view-cards')
  await fill('office-search','')
  await click('photo-qa-engineer')
  await wait('preset choices', 'document.querySelectorAll("[data-testid^=portrait-]").length >= 6')
  await evaluate('document.querySelector("[data-testid^=portrait-]").click()')
  await wait('preset selection', '!!document.querySelector("[data-testid^=portrait-][aria-pressed=true]")')
  await click('photo-remove')
  await wait('portrait restored','!el("desk-qa-engineer")?.querySelector("canvas.office-photo") && !document.querySelector("dialog[open]")')
  await click('chat-qa-engineer')
  await viewport(360,740)
  await shot('chat','!!el("voice-start") && !el("code")')
  await viewport(1360)
  await click('voice-start')
  await wait('recording','!!el("voice-stop")')
  await sleep(1600)
  await click('voice-stop')
  await wait('preview ready','el("voice-preview")?.readyState >= 1')
  await click('chat-send')
  await wait('voice playback','el("voice-note")?.readyState >= 1')
  await fill('chat-input','What are my tasks?')
  await click('chat-send')
  await wait('local reply','!!el("chat-reply")?.textContent.trim()')
  await fill('chat-mode','manual')
  await fill('chat-input','Draft a test case')
  await fill('chat-paste','A manual test answer')
  await click('chat-send')
  await wait('manual reply','el("chat-manual-reply")?.textContent === "A manual test answer"')
  await dismiss()
  await click('chat-cto')
  await wait('isolated conversation','!!el("chat-input") && !el("chat-reply") && !el("voice-note")')
  await dismiss()
  await click('chat-qa-engineer')
  await wait('voice and manual history restored','!!el("voice-note") && !!el("chat-manual-reply")')
  await dismiss()
  await click('settings')
  await fill('company-name', 'Studio Sample')
  await click('rename')
  await wait('rename', 'document.querySelector("aside").textContent.includes("Studio Sample")')
  await view('board')
  await fill('project-filter', 'catalog')
  await click('task-' + tasks[0].id)
  for (const [kind, seq] of [['note',1], ['summary',2]]) {
    await fill('activity-kind', kind)
    await fill('activity-text', 'Sample ' + kind)
    await click('activity-send')
    await wait(kind, '!!el("event-' + seq + '")')
  }
  await fill('activity-kind', 'review')
  await fill('review-action', 'Review mock layout')
  await fill('review-target', 'Sample page')
  await fill('review-diff', 'Use shorter heading')
  await click('activity-send')
  await wait('local review', '!!el("event-3")')
  for (const type of ['keyDown','keyUp']) {
    await page('Input.dispatchKeyEvent', { type, key:'Escape', code:'Escape', windowsVirtualKeyCode:27 })
  }
  await wait('close thread', '!document.querySelector("dialog[open]")')
  await view('approvals')
  await viewport(320,640)
  await viewport(1360)
  await click('approve-3')
  await wait('local decision', '!!el("decision-3") && !el("approve-3")')
  if (board().tasks.find(t => t.id === tasks[0].id).status !== 'todo') throw Error('Review changed task status')
  await click('nav-planner')
  await viewport(320,640)
  await viewport(768,1024)
  // With a connected AI the smart plan is suggested. This journey checks the split that needs none.
  await wait('smart plan suggested','el("planner-ai")?.checked && !!el("planner-consent") && el("planner-preview").disabled')
  await click('planner-quick')
  await fill('planner-id','shipping')
  await fill('planner-brief','Build a shipment tracking REST API and web dashboard with tests and a deployment plan')
  await viewport(1360)
  await shot('director','!!el("planner-preview") && !el("code")')
  await fill('planner-mode','manual')
  await fill('planner-strategy','economy')
  await click('planner-preview')
  await fill('planner-owner-0','devops-engineer')
  await wait('preserve strategy','el("planner-route-0").value==="claude-standard" && el("planner-model-0").value==="sonnet"')
  await click('planner-edit')
  await fill('planner-mode','hybrid')
  await fill('planner-strategy','balanced')
  await click('planner-preview')
  await wait('plan','!!el("planner-task-0")')
  if(board().projects.some(p=>p.id==='shipping')) throw Error('Preview changed board')
  await wait('plan names disconnected AI','el("planner-connection")?.querySelectorAll("li").length>0')
  await viewport(320,640)
  await wait('connection note fits phone','el("planner-connection").scrollWidth<=el("planner-connection").clientWidth+1')
  await click('planner-use-connected')
  await wait('connected models applied','!el("planner-connection") && [...document.querySelectorAll("[data-testid^=planner-route-]")].every(x=>x.value.startsWith("claude-")) && !el("planner-approve").checked')
  await viewport(360)
  await shot('review','!!el("planner-title-0") && !el("code")')
  await fill('planner-title-0','Confirm shipment tracking requirements')
  await click('planner-approve')
  await click('planner-commit')
  await wait('plan confirmation','!!el("planner-success")')
  const planned=board().tasks.filter(t=>t.project==='shipping')
  if(planned.length<2||!planned[0].title.includes('Confirm shipment tracking requirements')||
    planned.some(t=>t.status!=='todo')||!planned.some(t=>t.after.length)) throw Error('Unexpected project handoff')
  set('T002','done','Fixture design approved')
  await click('planner-first')
  await wait('first ready room','!!el("task-start")')
  await click('task-start')
  await wait('room suggestion visible and editable','!!el("room-suggestion") && !el("room-text")?.readOnly')
  await wait('assigned kickoff','el("room-kind")?.value==="start" && el("room-provider")?.value==="sonnet" && el("room-text")?.value.includes("SRS")')
  await click('room-preview')
  await wait('start preview','el("room-prompt")?.textContent.includes("business-analyst")')
  await wait('restricted execution preview','document.querySelector("[data-testid=execution-notice][data-harness=claude-restricted]") !== null')
  await click('room-consent')
  await fill('room-text','Prepare a concise SRS with one synthetic acceptance case.')
  await wait('edit invalidated consent','!!el("room-preview") && !el("room-send")')
  await click('room-preview')
  await wait('edited prompt visible','el("room-prompt")?.textContent.includes("synthetic acceptance case") && !el("room-consent")?.checked')
  if(board().tasks.find(t=>t.id===planned[0].id).status!=='todo')throw Error('Preview claimed work')
  await click('room-consent')
  await click('room-send')
  await wait('verified kickoff','!!el("start-evidence") && !el("task-start") && el("room-log")?.textContent.includes("Which users")')
  await wait('board updated','!!el("join-'+planned[0].id+'")?.querySelector("[data-state=waiting]")')
  await click('plan-review')
  await wait('review dialog','el("plan-diff")?.closest("dialog")?.open')
  await click('plan-close')
  await click('worker-toggle')
  await wait('mandate offer without a request','el("mandate").dataset.state==="none" && !el("mandate-start").disabled && el("mandate-limit").value==="30"')
  await wait('smart defaults','el("worker-model").value==="smart" && !el("worker-shared").checked && !el("worker-opus").checked')
  await wait('balanced preset','el("preset-balanced").ariaPressed==="true" && !el("worker-advanced").open')
  await click('preset-economy')
  await wait('economy preset','el("worker-limit").value==="1" && !el("worker-shared").checked && !el("worker-opus").checked')
  await fill('worker-cap','0')
  await wait('custom settings clear the preset','!document.querySelector(".worker-presets [aria-pressed=true]")')
  await click('worker-preview')
  await wait('preview has one local step and no dispatch',`(() => {
    const plan=el('execution-plan')
    return plan?.dataset.calls==='0' && plan.dataset.saved==='1'
      && el('plan-step-0')?.closest('summary')?.textContent.includes('${planned[0].id}')
      && !el('plan-step-1') && el('worker-consent')?.checked===false && el('worker-start')?.disabled
  })()`)
  await viewport(320,640)
  await wait('execution plan fits phone','el("execution-plan").scrollWidth<=el("execution-plan").clientWidth+1')
  await viewport(1360)
  await click('worker-consent')
  await click('worker-start')
  await wait('analyst file','!!el("delivery-'+planned[0].id+'")')
  await wait('batch ended message',`el("batch-ended")?.dataset.project==="shipping" &&
    !!el("batch-ended").closest("[role=status]") && document.title.startsWith("●")`)
  await click('batch-dismiss')
  await wait('batch message dismissed','!el("batch-ended") && !document.title.startsWith("●")')
  await click('open-'+planned[0].id+'-0')
  await wait('analyst file content','el("worker-file")?.textContent.includes("Which users")')
  await viewport(360)
  await viewport(1360)
  await click('worker-toggle')
  await wait('kickoff retained after refresh','!!el("start-evidence") && !el("task-start")')
  await click('home')
  await wait('CEO project selector', '!!el("ceo-decisions")?.querySelector("select")')
  await evaluate(`(() => {
    const panel=el('ceo-decisions')
    panel.querySelector('summary').click()
    const projects=panel.querySelector('select')
    projects.value='shipping'
    projects.dispatchEvent(new Event('change',{bubbles:true}))
    return true
  })()`)
  const reportReady=`(() => {
    const panel=el('ceo-decisions')
    const suggestion=panel?.querySelector('article')
    const arabic=document.documentElement.dir==='rtl'
    return panel?.open && panel.querySelector('.decision-metrics b')?.textContent==='0'
      && suggestion?.querySelector('strong')?.textContent===(arabic?'الخطوة المقترحة':'Suggested next step')
      && suggestion.querySelector('button bdi')?.textContent==='${planned[0].id}'
      && suggestion.querySelector('span')?.textContent===(arabic?'راجع الملفات قبل قرار القبول':'Inspect files before deciding on acceptance')
      && suggestion.querySelectorAll('button').length===1
      && !panel.textContent.includes('Which users')
  })()`
  await wait('saved delivery with zero new calls and no reply body',reportReady)
  const reportDirection=await evaluate('document.documentElement.dir')
  for(const direction of [reportDirection,reportDirection==='rtl'?'ltr':'rtl']){
    await wait('CEO report direction '+direction,'document.documentElement.dir==="'+direction+'"')
    await wait('retained CEO report',reportReady)
    await viewport(320,640)
    await wait('owner suggestion retained on phone',reportReady)
    await wait('CEO report fits phone','el("ceo-decisions").scrollWidth<=el("ceo-decisions").clientWidth+1')
    await viewport(1360)
    await click('lang')
  }
  await wait('restore report language','document.documentElement.dir==="'+reportDirection+'"')
  // One step, so a refresh cannot restore the old value before the change event.
  await evaluate(`(() => {
    const projects=el('ceo-decisions').querySelector('select')
    projects.value='demo'
    projects.dispatchEvent(new Event('change',{bubbles:true}))
    return true
  })()`)
  await wait('switch clears previous project deliveries',`!!el("ceo-decisions")?.querySelector(".decision-metrics") && !el("ceo-decisions").textContent.includes('${planned[0].id}')`)
  if(board().tasks.find(t=>t.id===planned[0].id)?.status!=='waiting')throw Error('CEO suggestion changed task state')
  await view('board')
  await click('task-'+planned[0].id)
  await wait('assignment details','el("assignment-details")?.textContent.includes("sonnet")')
  await viewport(360,800)
  await wait('task room reachable on phone','el("task-room").getBoundingClientRect().height>=42')
  await click('task-room')
  await wait('phone lands on the delivery','!!el("delivery-'+planned[0].id+'") && (y=>y>0&&y<innerHeight/2)(el("delivery-'+planned[0].id+'").getBoundingClientRect().top)')
  await viewport(1360)
  await wait('handoff option available','!!el("accept-preview-'+planned[0].id+'") && !el("accept-preview-'+planned[0].id+'").disabled')
  await click('accept-preview-'+planned[0].id)
  await wait('next batch preview needs fresh consent',`el("handoff-status")?.dataset.result==="ready" &&
    !!el("execution-plan") && el("worker-consent")?.checked===false && el("worker-start")?.disabled`)
  const afterAccept=board().tasks.filter(task=>task.project==='shipping')
  if(afterAccept.find(t=>t.id===planned[0].id)?.status!=='done' ||
    afterAccept.some(t=>t.id!==planned[0].id&&t.status!=='todo'))throw Error('Unexpected handoff state')
  await view('board')
  await click('task-'+planned[1].id)
  await viewport(360,800)
  await click('task-room')
  await wait('phone lands on the task room','!!el("room-log") && (y=>y>0&&y<innerHeight/2)(document.querySelector(".hub-room").getBoundingClientRect().top)')
  await viewport(1360)
  await view('board')
  await fill('project-filter','demo')
  await click('task-'+sample.id)
  await wait('run options','!!el("run-provider")?.querySelector("option[value=sonnet]")')
  await viewport(360)
  await fill('run-filename','status.js')
  await fill('run-source',"export const status = 'pending'")
  await fill('run-proposal',"export const status = 'manual'")
  await click('run-approve')
  await wait('manual download enabled','!el("run-download").disabled')
  await fill('run-proposal','')
  await wait('approval reset','!el("run-approve")?.checked')
  await fill('run-provider','sonnet')
  await fill('run-source','offline-test')
  await click('run-consent')
  await click('run-draft')
  await wait('failed request counted','el("run-remaining")?.textContent==="5" && !el("run-consent").checked')
  await fill('run-source',"export const status = 'pending'")
  await wait('consent required','el("run-draft").disabled')
  await click('run-consent')
  await click('run-draft')
  await wait('draft response',`el("run-proposal").value==="export const status = 'ready'"`)
  await wait('review needs consent','!el("run-consent").checked')
  await click('run-consent')
  await click('run-review')
  await wait('independent feedback','el("run-feedback")?.textContent.includes("Review fixture")')
  await viewport(1360)
  const downloads = join(dir,'downloads')
  mkdirSync(downloads)
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})
  await click('run-approve')
  await click('run-download')
  for(let i=0;i<50&&!readdirSync(downloads).includes('status.proposed.js');i++) await sleep(100)
  if(readFileSync(join(downloads,'status.proposed.js'),'utf8')!=="export const status = 'ready'" ||
    board().tasks.find(t=>t.id===sample.id)?.status!=='doing') throw Error('Unexpected export or task transition')
  await dismiss()
  await wait('run activity','el("run-activity")?.querySelectorAll("li").length===3 && !el("run-activity").textContent.includes("status.js")')
  await click('settings')
  await click('backup-download')
  const backupFile=()=>readdirSync(downloads).find(name=>/^office-backup-.*\.json$/.test(name))
  for(let i=0;i<50&&!backupFile();i++) await sleep(100)
  const saved=readFileSync(join(downloads,backupFile()),'utf8')
  const checkBackup=text=>evaluate(`(() => {
    const files=new DataTransfer()
    files.items.add(new File([${JSON.stringify(text)}],"backup.json",{type:"application/json"}))
    el("backup-file").files=files.files
    el("backup-file").dispatchEvent(new Event("change",{bubbles:true}))
  })()`)
  await checkBackup(saved)
  await wait('downloaded backup is valid','!!el("backup-result")?.querySelector(".backup-ok dl")')
  await checkBackup(saved.replace('"sha256":"','"sha256":"0'))
  await wait('changed backup is refused','!!el("backup-result")?.querySelector(".backup-error")')
  await click('team')
  await click('view-cards')
  await click('assign-devops-engineer')
  await click('workspace-new')
  await fill('workspace-id','ops-lab')
  await fill('workspace-name','Ops Lab')
  await fill('workspace-brief','Deploy an internal dashboard to a staging environment')
  await fill('workspace-repo','https://example.org/demo.git')
  await click('workspace-save')
  await wait('selected employee','el("workspace-owner")?.value==="devops-engineer"')
  await fill('workspace-title','Plan the IIS deployment')
  await click('workspace-save')
  await wait('assigned room','el("room-log")?.textContent.includes("devops-engineer")')
  await wait('no silent substitution','el("room-provider")?.value==="" && !!el("model-required")')
  await fill('room-provider','sonnet')
  await click('check-login')
  await wait('local login only','el("login-status")?.parentElement.dataset.state==="signed-in" && !el("room-prompt")')
  await click('workspace-library')
  await wait('files ready','!!el("library-files") && !el("library-files").matches(":disabled")')
  await evaluate(`(() => {
    const dt=new DataTransfer()
    dt.items.add(new File(["# Requirements\\n\\nexcluded "+"release plan ".repeat(230)+"Require health checks before promotion"],"SRS.md"))
    const html=new File(['<style>h1{color:teal}</style><h1 style="margin: 15px" onclick="bad()">Dashboard</h1><div STYLE = "padding:5px"><p style="color:red">Status</p></div><script>bad()</script><img src="https://invalid.invalid/"><a href="https://invalid.invalid/">Go</a>'],"mock.html")
    Object.defineProperty(html,'webkitRelativePath',{value:'UI/mock.html'})
    dt.items.add(html)
    dt.items.add(new File(["excluded"],".env"))
    const node=el("library-files")
    node.files=dt.files
    node.dispatchEvent(new Event("change",{bubbles:true}))
  })()`)
  await click('library-confirm')
  await wait('snapshot stored','!!el("library-item") && !el("library-item").matches(":disabled")')
  await wait('rendered Markdown','el("library").querySelector(".doc-body h2")?.textContent==="Requirements"')
  await viewport(360,500)
  for(const dir of ['ltr','rtl']){
    await wait('document overflow '+dir,`(() => {
      const body=el("library").querySelector(".doc-body")
      body.dir="${dir}"
      body.scrollTop=body.scrollHeight
      return body.scrollTop>0 && body.scrollWidth<=body.clientWidth+1
    })()`)
  }
  await evaluate('el("library").querySelector(".doc-dir button").click()')
  await wait('static HTML preview',`(() => {
    const frame=el("library").querySelector("iframe")
    return frame && frame.getAttribute("sandbox")==="" && frame.srcdoc.includes("Dashboard") && frame.srcdoc.includes("padding:5px") && frame.srcdoc.includes("color:red") && !/bad\\(|invalid.invalid|onclick|<script/i.test(frame.srcdoc)
  })()`)
  await viewport(360)
  await wait('inline style converted to nonce stylesheet',`el("library").querySelector("iframe").srcdoc.includes("margin: 15px") && !el("library").querySelector("iframe").srcdoc.includes(" style=")`)
  const violations=await evaluate('window.officeCsp.filter(d=>d[0].startsWith("style-src"))')
  if(violations.length)throw Error('Unexpected style violations '+JSON.stringify(violations.slice(0,4)))
  await evaluate('el("library").querySelector("[data-testid=doc-mode]").click()')
  await wait('HTML source','el("library").querySelector(".doc-body pre")?.textContent.includes("<h1")')
  await viewport(1360)
  await fill('library-search','HEALTH CHECKS')
  await wait('local content hit','el("library-match")?.textContent.includes("health checks")')
  await click('library-item')
  await click('library-use-match')
  await wait('focused passage','el("library-excerpt")?.value.includes("Require health checks") && !el("library-excerpt").value.includes("excluded")')
  await click('library-attach')
  await fill('room-kind','ask')
  await fill('room-provider','sonnet')
  await fill('room-text','How should we release this?')
  await click('room-preview')
  await wait('scope','el("room-prompt")?.textContent.includes("Require health checks") && !el("room-prompt").textContent.includes("excluded")')
  await click('room-consent')
  await click('room-send')
  await wait('DevOps answer','el("room-log")?.textContent.includes("staging pipeline")')
  await wait('formatted reply','el("room-log")?.querySelector("strong")?.textContent==="Windows Server 2022"')
  await fill('room-kind','invite')
  await fill('room-target','ui-ux-designer')
  await click('room-send')
  await wait('two participants','document.querySelectorAll(".meeting-seat").length===2')
  await fill('room-kind','handoff')
  await fill('room-target','ui-ux-designer')
  await fill('room-text','Please review the release screen')
  await click('room-send')
  await wait('handoff','el("room-log")?.textContent.includes("Lead changed to ui-ux-designer")')
  await viewport(1440,1000)
  await click('team')
  await click('view-cards')
  await click('assign-ui-ux-designer')
  await wait('designer sees handoff','el("room-log")?.textContent.includes("Lead changed to ui-ux-designer")')
  await fill('room-kind','review')
  await fill('room-target','ui-ux-designer')
  await fill('room-provider','sonnet')
  await click('room-starter')
  await click('room-preview')
  await wait('context follows handoff','el("room-prompt")?.textContent.includes("staging pipeline") && el("room-prompt").textContent.includes("Windows Server 2022")')
  await click('room-consent')
  await click('room-send')
  await wait('designer review','el("room-log")?.textContent.includes("mockup is ready")')
  for(let i=1;i<50;i++)add('ui-ux-designer',i%2?
    'Review the staging dashboard on desktop and mobile before the upcoming release '+i:
    'مراجعة تفاصيل واجهة المشروع واختبار حالات العرض على كل الشاشات قبل التسليم '+i,'ops-lab')
  await evaluate('document.querySelector("button.refresh").click()')
  const noOverlap = async () => wait('50 non-overlapping room cards and shared desk',`(()=>{
    const rows=Array.from(document.querySelectorAll('.hub-list button'))
    const rect=e=>e.getBoundingClientRect()
    return rows.length===50 && document.querySelectorAll('.meeting-seat .pixel-person').length===2 &&
      !!document.querySelector('.conference-table') && rows.every((e,i)=>{
        const meta=rect(e.querySelector('small')), title=rect(e.querySelector(':scope > bdi')), r=rect(e)
        const prev=i?rect(rows[i-1]):null
        return meta.top>=r.top && title.top>=meta.bottom && title.bottom<=r.bottom+1 &&
          (!prev||prev.bottom<=r.top||prev.right<=r.left||prev.left>=r.right)
      })
  })()`)
  await sleep(650)
  await noOverlap()
  await evaluate('window.scrollTo(0,0)')
  await shot('rooms','!!el("room-lead") && !el("code")')
  await viewport(360,800)
  await noOverlap()
  await evaluate('document.querySelector(".meeting-floor").scrollIntoView({block:"center"})')
  await sleep(400)
  await shot('roomsphone','!!el("room-lead") && !el("code")')
  await viewport(768)
  await noOverlap()
  await click('lang')
  await click('theme')
  await viewport(1700,820)
  await noOverlap()
  await evaluate('document.querySelector(".meeting-floor").scrollIntoView({block:"center"})')
  await sleep(400)
  await shot('roomswide','!!el("room-lead") && !el("code")')
  await click('lang')
  await click('theme')
  await viewport(1360)
  await click('workspace-edit')
  await fill('workspace-name','Ops Studio')
  await click('workspace-save')
  await wait('updated','el("workspace-list")?.selectedOptions[0].textContent.includes("Ops Studio")')
  await click('workspace-edit')
  await click('workspace-delete')
  await click('workspace-confirm')
  await click('workspace-trash')
  await click('restore-ops-lab')
  await wait('restored transcript','el("room-log")?.textContent.includes("staging pipeline")')
  await click('workspace-library')
  await wait('restored library','el("library")?.textContent.includes("SRS.md")')
  if(JSON.parse(readFileSync(join(dir,'office/board/tasks.json'),'utf8')).tasks.length)throw Error('Tracked seed was modified')
  await click('lang')
  await wait('remember display','localStorage.getItem("office.display.lang")==="en" && localStorage.getItem("office.display.theme")==="dark"')
  await view('board')
  await wait('simulate expired provider session',`(() => {
    const real=window.fetch
    window.fetch=(url,opts)=>url==='/v1/providers'?Promise.resolve(new Response('{}',{status:401})):real(url,opts)
    return true
  })()`)
  await click('settings')
  await wait('expired provider session returns to owner sign-in','!!el("session-expired") && !!el("code") && !el("settings") && !el("code").value')
  await page('Page.reload', {ignoreCache:true})
  await sleep(420)
  await wait('reload locks session but retains theme','!!el("code") && document.documentElement.lang==="en" && document.documentElement.dataset.theme==="dark"')
}

let office
let child
try {
  office = await fixture()
  child = spawn('google-chrome', [
    '--headless', '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-dev-shm-usage', '--remote-debugging-pipe', '--disable-background-networking',
    '--no-first-run', '--no-default-browser-check', '--disable-sync',
    '--user-data-dir=' + join(dir, 'profile'), 'about:blank'
  ], { stdio:['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
  await once(child, 'spawn')
  await check(child, office)
  console.log('Office browser checks passed')
} finally {
  if (child?.pid && child.exitCode === null && !child.signalCode) {
    const closed = once(child, 'close')
    child.kill()
    await closed
  }
  await office?.app.close()
  rmSync(dir, { recursive:true, force:true, maxRetries:3 })
}
