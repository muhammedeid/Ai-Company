// Reads JavaScript and TypeScript for mistakes that break it when it runs. Nothing is executed.
// The build on GitHub and the Office on its own computer both use this file, so they judge code alike.
// Written by the AI Office. The Office replaces this file when it uploads a delivery.
import {dirname,posix} from 'node:path'

const scripts=/\.([cm]?js|jsx|ts|tsx)$/i,typed=/\.tsx?$/i,html=/\.html?$/i
// Only faults that are wrong in any style: unknown names, writing to a constant, a key given twice, use before the
// declaration, a comparison that never holds, and await, break or return in the wrong place.
const unknown=[2304,2552,18004],faults=[1104,1105,1107,1108,1117,1155,1308,2448,2588,2839,2845,...unknown]
// Names that a runtime provides beside the browser.
const given=new Set(('process Buffer require module exports global __dirname __filename setImmediate clearImmediate '+
  'describe it test expect before after beforeEach afterEach beforeAll afterAll suite jest vi '+
  // Parts of some browsers that the description of the browser leaves out.
  'attachEvent detachEvent ActiveXObject webkitAudioContext SpeechRecognition webkitSpeechRecognition BarcodeDetector EyeDropper documentPictureInPicture scheduler navigation trustedTypes '+
  'importScripts clients registration skipWaiting WorkerGlobalScope ServiceWorkerGlobalScope DedicatedWorkerGlobalScope').split(' '))
const blank=text=>text.replace(/[^\n]/g,' ')

// The scripts of one page share their names, in the order of a browser. Inline ones keep their line numbers.
function pageScripts({path,content},byPath){
  const text=content.replace(/<!--[\s\S]*?-->/g,blank),classic=[],modules=[]
  let whole=!/\b(?:document\.write|eval)\s*\(|Object\.assign\(\s*(?:window|globalThis|self)\b/.test(text),n=0
  for(const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    const attribute=name=>new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))','i').exec(m[1])?.slice(1).find(v=>v!==undefined)
    const type=attribute('type')??'',src=attribute('src')
    if(type&&!/^(module|text\/javascript|application\/javascript)$/i.test(type))continue
    const list=/^module$/i.test(type)?modules:classic
    if(src===undefined){
      const at=m.index+m[0].indexOf('>')+1
      list.push({path:path+'.'+ ++n+'.js',shown:path,content:blank(text.slice(0,at))+m[2]})
      continue
    }
    const file=/^([a-z]+:)?\/\//i.test(src)?undefined:byPath.get(posix.normalize(src[0]==='/'?src.slice(1):posix.join(posix.dirname(path),src)).replace(/[?#].*$/,''))
    if(file)list.push(file)
    else whole=false
  }
  const ids=[...text.matchAll(/\s(?:id|name)\s*=\s*["']?([A-Za-z_$][\w$]*)/g)].map(m=>m[1])
  return {classic,modules,whole,ids}
}

// Libraries that somebody else wrote and packed are left alone, and a page without a script has nothing to read.
export const readable=({path,content})=>!/\.min\.\w+$/i.test(path)&&(scripts.test(path)||html.test(path)&&/<script\b/i.test(content))
export function readSource(ts,files,own=()=>true){
  const libraries=dirname(ts.getDefaultLibFilePath({})),kept=new Map()
  const options={allowJs:true,checkJs:true,noEmit:true,noResolve:true,skipLibCheck:true,strict:false,types:[],
    target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.Preserve}
  const usual=ts.createCompilerHost(options)
  // Every group is its own world. The descriptions of the browser are read once.
  function look(group,context=[]){
    const at=new Map([...context,...group].map(f=>['/source/'+f.path,f]))
    const host={...usual,useCaseSensitiveFileNames:()=>true,getCanonicalFileName:n=>n,getCurrentDirectory:()=>'/source',getDefaultLibLocation:()=>libraries,
      fileExists:n=>at.has(n),readFile:n=>at.get(n)?.content,directoryExists:()=>false,getDirectories:()=>[],
      getSourceFile(name,language){
        const f=at.get(name)
        // Types that a comment describes are words for people, and the browser never reads them.
        if(f)return ts.createSourceFile(name,f.content,{...(typeof language==='object'?language:{languageVersion:language}),jsDocParsingMode:ts.JSDocParsingMode.ParseNone},true)
        if(!kept.has(name))kept.set(name,usual.getSourceFile(name,language))
        return kept.get(name)
      }}
    const program=ts.createProgram([...at.keys()],options,host),out=[]
    for(const [name,f] of at){
      if(context.includes(f))continue
      const source=program.getSourceFile(name),broken=program.getSyntacticDiagnostics(source)
      const list=broken.length?broken.slice(0,1):program.getSemanticDiagnostics(source).filter(d=>faults.includes(d.code))
      for(const d of list){
        const word=source.text.slice(d.start,d.start+d.length)
        out.push({path:f.shown??f.path,line:source.getLineAndCharacterOfPosition(d.start??0).line+1,code:'TS'+d.code,broken:broken.length>0,name:unknown.includes(d.code)?word:'',
          alone:!source.externalModuleIndicator&&!source.commonJsModuleIndicator,typed:typed.test(name),word,
          text:ts.flattenDiagnosticMessageText(d.messageText,' ').replace(/\s+/g,' ').slice(0,200)})
      }
    }
    return out
  }
  // Names that the code creates or tests for in a way that the reader cannot follow.
  const all=files.map(f=>f.content).join('\n')
  const built=/\bdefine\s*:|DefinePlugin|--define/.test(all)
  const made=name=>{
    // A build can put a value in the place of such a name.
    if(built&&/^[A-Z_][A-Z\d_]*$/.test(name))return true
    const n=name.replace(/\$/g,'\\$&')
    return given.has(name)||new RegExp('\\b(?:window|globalThis|self|top|root|global)\\s*(?:\\?\\.|\\.)\\s*'+n+'(?![\\w$])|\\b(?:window|globalThis|self)\\s*\\[\\s*["\'`]'+n+'["\'`]|\\btypeof\\s+'+n+'(?![\\w$])|(?:^|[^.\\w$])'+n+'\\s*=(?!=)','m').test(all)
  }
  const checked=new Set(files.filter(readable).map(f=>f.path))
  const byPath=new Map(files.filter(f=>scripts.test(f.path)).map(f=>[f.path,f])),pages=files.filter(f=>html.test(f.path)).map(f=>pageScripts(f,byPath))
  const found=new Map(),seen=new Map(),key=f=>f.path+':'+f.line+':'+f.code+':'+f.name
  const note=(list,open)=>{
    for(const f of list){
      if(f.name&&(open||made(f.name))||f.code==='TS2588'&&f.word==='name')continue
      found.set(key(f),{...f,times:(found.get(key(f))?.times??0)+1})
    }
  }
  for(const {classic,whole,ids} of pages)if(classic.length){
    for(const f of new Set(classic.map(f=>f.shown??f.path)))seen.set(f,(seen.get(f)??0)+1)
    note(look([...new Set(classic)]).filter(f=>!ids.includes(f.name)),!whole)
  }
  // What no page loads as a plain script stands alone. Without imports it may count on names of a file that loads it.
  const used=new Set(pages.flatMap(p=>p.classic)),rest=new Set([...pages.flatMap(p=>p.modules),...byPath.values()].filter(f=>!used.has(f)))
  // A module may also use what the plain scripts and the elements of its page offer, or a library from outside.
  const around=pages.filter(p=>p.modules.length),ids=new Set(around.flatMap(p=>p.ids)),offered=new Set(around.flatMap(p=>p.classic))
  if(rest.size)note(look([...rest],[...offered]).filter(f=>!f.name||!f.alone&&!f.typed&&!ids.has(f.name)),around.some(p=>!p.whole))
  // A script of several pages is wrong only when the name is missing in each of them.
  return [...found.values()].filter(f=>own(f.path)&&checked.has(f.path)&&(!f.name||f.times>=(seen.get(f.path)??1)))
    .sort((a,b)=>a.path.localeCompare(b.path)||a.line-b.line).map(({path,line,code,broken,text})=>({path,line,code,broken,text}))
}
