import {spawn} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {createServer} from 'node:http'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {json,requireThat} from './common.mjs'
import {findBrowser,only} from '../apps/api/src/browser.mjs'
import {developer} from '../apps/api/src/reviews.mjs'
import {serveFiles} from '../apps/api/src/serve-files.mjs'
import {finding} from '../apps/web/src/rooms/findings.mjs'

// Compares the Office with one session of the strongest model on the same idea. The owner chooses before anything says
// which is which. One folder on this computer holds it all: idea.md, office/, solo/ and notes.json.
//   node scripts/blind-pair.mjs solo FOLDER --yes [--requests=1] [--minutes=60]
//                                                                     one Claude session builds idea.md, and with more requests
//                                                                     looks at pictures of its page and improves it, in one chat
//   node scripts/blind-pair.mjs office FOLDER PROJECT --planning=N --planning-minutes=M
//                                                                     copies that project's finished code and its numbers
//   node scripts/blind-pair.mjs try FOLDER                            uses both like a visitor and keeps the faults. No request.
//   node scripts/blind-pair.mjs open FOLDER [--minutes=9]             shows both without names and saves the choice
const sides=['office','solo']
const notesOf=folder=>existsSync(join(folder,'notes.json'))?JSON.parse(readFileSync(join(folder,'notes.json'),'utf8')):{}
const note=(folder,data)=>{const all={...notesOf(folder),...data};writeFileSync(join(folder,'notes.json'),JSON.stringify(all,null,2)+'\n');return all}
const text=/\.(html?|css|m?js|json|svg|txt|csv|xml|md)$/i
export function filesOf(folder,parts=[]){
  return readdirSync(join(folder,...parts),{withFileTypes:true}).flatMap(row=>row.isDirectory()?filesOf(folder,[...parts,row.name]):
    row.isFile()?[{path:[...parts,row.name].join('/'),content:readFileSync(join(folder,...parts,row.name),text.test(row.name)?'utf8':undefined)}]:[])
}

// What a person says in a chat after the first answer: here is how it looks, go on. It names no fault that the Office found.
export const onward=pictures=>'These pictures show your page as it is now:\n'+pictures.map(p=>'- chat-pictures/'+p.name+': '+p.page+', '+p.view+', '+p.about).join('\n')+
  '\n\nOpen them. Read the request at the start of this conversation again and judge your page against it, as the person who asked for it would: what is wrong, missing, weak or unfinished, in how it works and in how it looks, on a computer and on a phone? Then improve the files in the current folder. Leave chat-pictures/ alone. When you would change nothing any more, change no file and answer only DONE.'

export async function solo(folder,work,limit=60,most=1,look,ready=()=>{}){
  const place=join(folder,'solo'),{requests=0,minutes=0}=notesOf(folder).solo??{},from=Date.now()
  requireThat(!existsSync(place),'solo/ is already there. One session has run for this pair.')
  const idea=readFileSync(join(folder,'idea.md'),'utf8').trim()
  requireThat(idea,'idea.md is empty.')
  requireThat(Number.isInteger(most)&&most>=1&&most<=10,'One session takes 1 to 10 requests.')
  mkdirSync(place)
  const signal=AbortSignal.timeout(limit*60000),shown=join(place,'chat-pictures'),whole=join(folder,'solo-whole')
  let sent=0,turns=0,output=0
  const say=async prompt=>{
    // Counted before it leaves, so a run that is killed is counted too, and its half result is not shown.
    ready()
    sent++
    keep({turns,output,broke:'stopped from outside'})
    const r=await work({modelId:'opus',consent:true,write:true,cwd:place,signal,prompt});turns+=r.turns??0;output+=r.output??0;return r
  }
  const state=()=>JSON.stringify(filesOf(place).filter(f=>!f.path.startsWith('chat-pictures/')).map(f=>[f.path,String(f.content)]).sort())
  // A session that broke off is paid for too, so it stays in the numbers of the next one.
  const keep=more=>note(folder,{solo:{requests:requests+sent,minutes:Math.round((minutes+(Date.now()-from)/60000)*10)/10,...more}}).solo
  try{
    await say(idea+'\n\nBuild the complete result as files in the current folder. It must open directly from index.html in a browser, with no build step.')
    let ended='limit'
    while(sent<most){
      const before=state()
      // A later message that breaks off leaves half a change behind, so the last whole version is kept beside it.
      rmSync(whole,{recursive:true,force:true})
      cpSync(place,whole,{recursive:true})
      try{
        rmSync(shown,{recursive:true,force:true})
        mkdirSync(shown)
        const answer=await say(onward(await look(filesOf(whole),shown)))
        rmSync(shown,{recursive:true,force:true})
        if(state()===before||/^DONE\b/.test(answer.text??'')){ended='done';break}
      }catch(error){
        // The folder itself stays, because on Windows the ended session can still hold it for a moment.
        for(const name of readdirSync(place))rmSync(join(place,name),{recursive:true,force:true,maxRetries:5,retryDelay:200})
        cpSync(whole,place,{recursive:true})
        ended='broke off later: '+(signal.aborted?'the total time was over':error.message)
        break
      }
    }
    rmSync(whole,{recursive:true,force:true})
    return keep({turns,output,...(most>1?{ended}:{})})
  }catch(error){
    keep({broke:error.message})
    throw Error('The session broke off ('+error.message+'). It counts as a request. Move solo/ away before another one is approved.')
  }
}

// The Office has finished with a task when it is accepted, or when only the owner's word is missing. The comparison comes
// before that word, because a page that the owner has already seen is no blind choice.
export function office(folder,project,{planning,minutes},read=json){
  requireThat(!existsSync(join(folder,'office')),'office/ is already there.')
  requireThat(/^[a-z0-9-]{1,48}$/.test(project??'')&&Number.isInteger(planning)&&planning>=0&&minutes>=0,'Name the project and add --planning=N and --planning-minutes=M, the requests and the time that its plan used.')
  const home='office/memory/private/',{items}=read(home+'worker-'+project+'.json'),{used,spent=0,worked,log}=read(home+'mandate-'+project+'.json'),{tasks}=read(home+'board.json')
  const last=new Map(log.filter(e=>e.task).map(e=>[e.task,e.kind==='ask'?e.reason:e.kind])),code=tasks.filter(t=>t.project===project&&developer(t))
  const open=code.filter(t=>t.status!=='done'&&!['code','look','remarks','unproven','publish','sensitive','criteria','evidence'].includes(last.get(t.id)))
  requireThat(code.length&&!open.length,code.length?'The Office still works on '+open.map(t=>t.id).join(', ')+'.':'This project has no code.')
  return {made:code.map(t=>items.find(e=>e.id===t.id)),numbers:{requests:spent+used+planning,planning,...(worked?{minutes:Math.round(worked/6000+minutes*10)/10}:{}),tasks:items.length,
    corrections:log.filter(e=>e.kind==='revise').length,decisions:log.filter(e=>e.kind==='ask').length}}
}
// The page that a visitor opens first: the index file nearest to the top, or else the first page.
export const startOf=files=>files.map(f=>f.path).filter(p=>/\.html?$/i.test(p)).sort((a,b)=>/(^|\/)index\.html?$/i.test(b)-/(^|\/)index\.html?$/i.test(a)||a.split('/').length-b.split('/').length||a.localeCompare(b))[0]

// Both versions open at the top of their address, so the name of a folder tells nothing about the maker.
export function atTop(files){
  const start=startOf(files),home=start.slice(0,start.lastIndexOf('/')+1)
  return {start:encodeURIComponent(start.slice(home.length)),files:home?[...files,...files.filter(f=>f.path.startsWith(home)).map(f=>({...f,path:f.path.slice(home.length)}))]:files}
}

const page=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>1 / 2</title><link rel="icon" href="data:,"><style>
:root{font:17px/1.6 "Segoe UI",Tahoma,Arial,sans-serif;color:#f1faf8;background:#0e2a32}*{box-sizing:border-box}body{margin:0;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr)}
header{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:center;padding:10px 18px}header p{margin:0;flex:1 1 16rem}header div{display:flex;gap:6px}
button{font:inherit;font-weight:600;min-height:44px;padding:6px 18px;border-radius:10px;border:1px solid #4d7480;background:none;color:inherit;cursor:pointer}button[aria-pressed=true]{background:#f1faf8;color:#0e2a32}
button.go{background:#ffc46b;border-color:#ffc46b;color:#2b1a00}:focus-visible{outline:3px solid #7cc4ff;outline-offset:2px}
main{display:grid;place-items:center;padding:0 12px 12px;min-height:0}iframe{width:100%;height:100%;border:0;outline:1px solid #4d7480;border-radius:10px;background:#fff}iframe[hidden]{display:none}.phone iframe{width:390px;max-width:100%;height:min(844px,100%)}
dialog{width:min(620px,calc(100vw - 32px));border:0;border-radius:16px;padding:26px;color:#10262c;background:#fff}dialog::backdrop{background:#06161bcc}dialog h1{font-size:1.45rem;margin:0 0 10px}dialog p{margin:0 0 14px}
dialog .row{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}dialog button{border-color:#8fa9b0}label{display:grid;gap:8px}textarea{font:inherit;width:100%;padding:10px;border:1px solid #8fa9b0;border-radius:10px}
table{border-collapse:collapse;width:100%}th,td{text-align:start;padding:8px 6px;border-top:1px solid #d5e0e3;vertical-align:top}[role=alert]{color:#a02c12}dialog .note{margin:12px 0 0;font-size:.9rem;color:#3d565e}</style></head><body>
<header><p id="hint"></p><div id="which" role="group"></div><div id="screen" role="group"></div><button class="go" id="choose"></button></header><main id="stage"></main>
<dialog id="start"></dialog><dialog id="ask"></dialog><dialog id="end"></dialog><script>
const D=__DATA__,ar=D.lang==='ar',t=(a,e)=>ar?a:e,$=id=>document.getElementById(id),add=(tag,to,text,more={})=>{const e=Object.assign(document.createElement(tag),more);if(text!==undefined)e.textContent=text;to.append(e);return e}
document.documentElement.lang=D.lang;document.documentElement.dir=ar?'rtl':'ltr'
const name=n=>t('النسخة ','Version ')+n,frames=D.sites.map((src,i)=>{const f=add('iframe',$('stage'),undefined,{title:name(i+1),hidden:i>0});f.sandbox='allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads';f.src=src;return f})
const group=(id,items,act)=>items.map(([value,label],i)=>{const b=add('button',$(id),label,{type:'button',onclick(){for(const x of $(id).children)x.setAttribute('aria-pressed',x===b);act(value)}});b.setAttribute('aria-pressed',i===0);return b})
group('which',[[0,name(1)],[1,name(2)]],n=>frames.forEach((f,i)=>{f.hidden=i!==n}))
group('screen',[['',t('كمبيوتر','Computer')],['phone',t('موبايل','Phone')]],c=>{$('stage').className=c})
$('hint').textContent=t('نفس الفكرة اتنفذت مرتين. جرّب الاتنين براحتك.','The same idea was built twice. Try both.');$('choose').textContent=t('جاهز أختار','Ready to choose')
const s=$('start');add('h1',s,t('أنهي أحسن؟','Which one is better?'));add('p',s,t('مش هنقولك مين عمل إيه غير بعد ما تختار. استخدم كل نسخة كأنك هتشتغل بيها بكرة، على الكمبيوتر وعلى الموبايل. كل حاجة بتكتبها بتفضل على جهازك.','You will learn who made which one after you choose. Use each version as if you needed it tomorrow, on a computer and on a phone. What you type stays on this computer.'))
add('button',add('div',s,undefined,{className:'row'}),t('ابدأ','Start'),{className:'go',onclick:()=>s.close()});s.showModal()
const q=$('ask');add('h1',q,t('هتستخدم أنهي؟','Which one would you use?'));const why=add('textarea',add('label',q,t('ليه؟ (اختياري)','Why? (optional)')),undefined,{rows:3,maxLength:600,dir:'auto'}),bad=add('p',q,'');bad.setAttribute('role','alert')
const row=add('div',q,undefined,{className:'row'})
for(const [value,label] of [[1,name(1)],[2,name(2)],[0,t('زي بعض','No difference')]])add('button',row,label,{className:value?'go':'',onclick:()=>save(value)})
add('button',row,t('لسه بجرّب','Still trying'),{onclick:()=>q.close()});$('choose').onclick=()=>q.showModal()
async function save(value){
  let r;try{r=await fetch('/choice',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({value,why:why.value})});if(!r.ok)throw 0;r=await r.json()}catch{bad.textContent=t('ما اتحفظش. جرّب تاني.','It was not saved. Try again.');return}
  q.close();$('choose').remove();const e=$('end');add('h1',e,r.head);const table=add('table',e)
  for(const cells of r.rows){const line=add('tr',table);cells.forEach((c,i)=>add(i?'td':'th',line,c))}
  for(const text of r.notes)add('p',e,text,{className:'note'})
  add('button',add('div',e,undefined,{className:'row'}),t('ارجع للنسختين','Back to the two versions'),{onclick:()=>e.close()});e.showModal()
}
</script></body></html>`

// The window of the owner. Nothing in it says who made what until the choice is saved.
export async function show(folder,{lang='ar'}={}){
  const t=(ar,en)=>lang==='ar'?ar:en
  const files=Object.fromEntries(sides.map(side=>[side,existsSync(join(folder,side))?filesOf(join(folder,side)):[]]))
  for(const side of sides)requireThat(startOf(files[side]),side+'/ holds no page.')
  requireThat(!notesOf(folder).solo?.broke,'The single session broke off, so its result is not complete.')
  // The order is drawn once, so closing and opening the window does not mix the two up.
  const {order=randomInt(2)?sides:[...sides].reverse()}=notesOf(folder)
  note(folder,{order})
  const sites=[]
  for(const side of order){const {start,files:all}=atTop(files[side]);sites.push({...await serveFiles(all),start})}
  let decide
  const chosen=new Promise(resolve=>{decide=resolve})
  const reveal=()=>{
    const all=notesOf(folder),who={office:t('المكتب','The Office'),solo:t('Opus لوحده','One Opus session')},of=(side,key)=>String(all[side]?.[key]??'—')
    // A fault that both screens show is one fault. A trial that broke off is no proof that there are no more.
    const met=side=>{
      const list=all.faults?.[side],lines=new Map()
      if(!list)return '—'
      for(const line of list){const same=line.replace(/ \((desktop|phone)\): /,': ');lines.set(same,lines.has(same)?finding(line,t).replace(/ \([^()]*\)$/,''):finding(line,t))}
      return lines.size+(all.tried?.[side]&&!all.tried[side].cut?'':t(' (جزء منها بس اتجرّب)',' (only a part was tried)'))+(lines.size?': '+[...lines.values()].slice(0,3).join('، '):'')
    }
    return {head:all.choice.picked==='same'?t('اختيارك اتسجل: زي بعض','Saved: no difference'):t('اختيارك اتسجل: ','Saved: ')+who[all.choice.picked],
      rows:[['',...order.map((side,i)=>t('النسخة ','Version ')+(i+1)+': '+who[side])],[t('الطلبات','Requests'),...order.map(side=>of(side,'requests'))],[t('دقايق شغل','Working minutes'),...order.map(side=>of(side,'minutes'))],
        [t('أعطال لقاها المكتب لما جرّبها','Faults that the Office met'),...order.map(met)]],
      notes:[...(/^broke off later/.test(all.solo?.ended??'')?[t('جلسة Opus لوحده اتقطعت وهي بتحسّن، فدي آخر نسخة كاملة منها.','The single Opus session was cut off while it was improving, so this is its last whole version.')]:[]),t('الأعطال دي لقتها نفس التجربة اللي المكتب بيصلّح بيها شغله، فالرقم ده بيميل للمكتب. اختيارك هو اللي بيحسب.','The Office corrects its own work with this same trial, so that number favours the Office. Your choice is what counts.')]}
  }
  let origin=''
  const server=createServer((req,res)=>{
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-src "+sites.map(s=>s.origin).join(' ')+"; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});res.end(body)}
    if(req.headers.host!==origin.slice(7))return send(404,'text/plain','')
    if(req.method==='GET'&&req.url==='/')return send(200,'text/html',page.replace('__DATA__',()=>JSON.stringify({lang,sites:sites.map(s=>s.origin+'/'+s.start)})))
    if(req.method!=='POST'||req.url!=='/choice'||req.headers.origin!==origin)return send(404,'text/plain','')
    let body=''
    req.on('data',part=>{body+=part;if(body.length>9000)req.destroy()}).on('end',()=>{
      let answer
      try{answer=JSON.parse(body)}catch{/* Refused below. */}
      if(![0,1,2].includes(answer?.value))return send(400,'text/plain','')
      // The first choice counts. A second one already knows the names.
      if(!notesOf(folder).choice)note(folder,{choice:{picked:answer.value?order[answer.value-1]:'same',why:String(answer.why??'').slice(0,600),at:new Date().toISOString()}})
      send(200,'application/json',JSON.stringify(reveal()))
      decide(notesOf(folder).choice)
    })
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  origin='http://127.0.0.1:'+server.address().port
  return {origin,sites:sites.map(s=>s.origin+'/'+s.start),chosen,close(){for(const s of sites)s.close();server.closeAllConnections();server.close()}}
}

async function main(){
  const args=process.argv.slice(2),flags=Object.fromEntries(args.filter(a=>a.startsWith('--')).map(a=>a.slice(2).split('='))),[act,where,project]=args.filter(a=>!a.startsWith('--'))
  requireThat(where&&existsSync(join(resolve(where),'idea.md')),'Name a folder that holds idea.md.')
  const folder=resolve(where)
  if(act==='solo'){
    const most=Number(flags.requests??1)
    requireThat('yes' in flags,'This sends up to '+most+' request(s) to Claude. Add --yes after the owner approved it.')
    const {enableClaude,proveWorkshop,takeSeat,workClaude}=await import('../apps/api/src/claude.mjs')
    enableClaude()
    requireThat(await proveWorkshop(),'Claude Code on this computer did not pass the check that it stays inside its folder.')
    const {photograph}=await import('../apps/api/src/camera.mjs'),{pagesOf}=await import('../apps/api/src/workshop.mjs'),seat=takeSeat(),from=Date.now()
    let sent=0
    // One chat stays open for all messages. A new one would not know the first message.
    const work=async input=>{
      console.log('Request '+(++sent)+' of at most '+most+' ('+Math.round((Date.now()-from)/60000)+' min)')
      // A chat has no short limit, and a whole page in one answer can take longer than one step in the Office.
      return workClaude({...input,seat,wait:3600000})
    }
    const look=async(files,out)=>(await photograph({files,pages:pagesOf(files),out,use:true})).pictures
    try{console.log(await solo(folder,work,Number(flags.minutes??60+12*(most-1)),most,look,()=>requireThat(!sent||seat.open(),'The chat has closed')))}finally{await seat.close()}
  }else if(act==='office'){
    const {readOutput}=await import('../apps/api/src/artifacts.mjs'),{made,numbers}=office(folder,project,{planning:Number(flags.planning),minutes:Number(flags['planning-minutes'])})
    for(const item of made)for(const [i,{path}] of item.files.entries()){
      const to=join(folder,'office',...path.split('/'))
      mkdirSync(dirname(to),{recursive:true})
      writeFileSync(to,readOutput(project,item,i))
    }
    console.log(note(folder,{office:numbers}).office)
  }else if(act==='try'){
    const {photograph}=await import('../apps/api/src/camera.mjs'),{pagesOf}=await import('../apps/api/src/workshop.mjs'),faults={},tried={}
    for(const side of sides){
      const files=filesOf(join(folder,side)),out=mkdtempSync(join(tmpdir(),'office-pair-'))
      try{
        const seen=await photograph({files,pages:pagesOf(files),out,use:true})
        faults[side]=[...seen.findings,...seen.faults]
        tried[side]=seen.tried
      }finally{rmSync(out,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
    }
    console.log(note(folder,{faults,tried}).faults)
  }else if(act==='open'){
    const browser=findBrowser()
    requireThat(browser,'Chrome or Edge is needed.')
    const window=await show(folder,{lang:flags.lang==='en'?'en':'ar'}),profile=mkdtempSync(join(tmpdir(),'office-pair-'))
    // This window reaches the two versions and nothing else, so nothing that the owner types can leave.
    const child=spawn(browser,['--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--start-maximized',
      ...only(window.origin,...window.sites.map(s=>new URL(s).origin)),window.origin],{stdio:'ignore'})
    const gone=new Promise(done=>child.on('exit',()=>done())),limit=new Promise(done=>setTimeout(done,Number(flags.minutes??9)*60000).unref())
    const choice=await Promise.race([window.chosen,gone,limit])
    console.log(choice?'Chosen: '+JSON.stringify(choice):'No choice yet. Run the same command to continue.')
    if(choice)await Promise.race([gone,limit])
    child.kill()
    await gone
    window.close()
    try{rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:200})}catch{/* The system clears its temporary folder later. */}
  }else requireThat(false,'Use solo, office, try or open.')
}
if(process.argv[1]?.endsWith('blind-pair.mjs'))main().catch(error=>{console.error(error.message);process.exitCode=1})
