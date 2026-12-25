// Turns the delivered pages into one app for Android and iPhone, with Capacitor around the same files.
// Android: verify.mjs calls it on every build. iPhone: node ci/phone.mjs ios, on a Mac.
// Written by the AI Office. The Office replaces this file when it uploads a delivery.
import {spawnSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join,relative,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'

export const appFile='phone-app.json'
const versions={'@capacitor/android':'8.7.2','@capacitor/cli':'8.7.2','@capacitor/core':'8.7.2','@capacitor/ios':'8.7.2','@aparajita/capacitor-secure-storage':'8.0.1'}
const kept=/\.(html?|css|m?js|json|svg|png|jpe?g|webp|gif|ico|woff2?|txt|webmanifest)$/i
// Anybody can unpack an app and read it, so the code of a server never goes into one. These names count only in the top folder,
// because the pages may well have their own js/api.
const left=new Set(['ci','node_modules','phone-build','test','tests','docs','api','server','backend','functions','migrations'])
const program=/^(package\.json|requirements.*\.txt|pyproject\.toml|go\.mod|composer\.json|.+\.(csproj|slnx?|py|php|go|java|cs))$/i
const inside=(name,holds)=>!name.split('/').slice(0,-1).some((part,i,parts)=>!i&&left.has(part.toLowerCase())||holds(parts.slice(0,i+1).join('/')))
// The names that Java keeps for itself cannot be part of an id.
const java=new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import '+
  'instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while').split(' '))
const notApp=/^(package(-lock)?|phone-app)\.json$|\.(test|spec)\.m?js$/i

// Answers with the settings of the app, or with what is wrong in them.
export function readApp(text,exists,holds=()=>false){
  let app
  try{app=JSON.parse(text)}catch{return {wrong:'is not valid JSON'}}
  const {name,id,page='index.html',icon='',color='#ffffff'}=app??{}
  if(typeof name!=='string'||!name.trim()||name.length>30||/[<>&"'\\\p{Cc}]|^\s*[@?]/u.test(name))return {wrong:'needs a name of at most 30 plain characters'}
  if(typeof id!=='string'||id.length>100||!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(id)||id.split('.').some(part=>java.has(part)))return {wrong:'needs an id such as com.example.tickets, with small letters and digits'}
  if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))return {wrong:'needs a color such as #0a7f5a'}
  for(const [what,value,type] of [['page',page,/\.html?$/i],['icon',icon,/\.svg$/i]]){
    if(what==='icon'&&!value)continue
    if(typeof value!=='string'||!/^[\w-]+(\/[\w-]+)*\.\w+$/.test(value)||!type.test(value)||!exists(value))return {wrong:'names a '+what+' that is not in the delivery'}
    if(what==='page'&&!inside(value,holds))return {wrong:'names a page in a folder that stays out of the app'}
  }
  return {name:name.trim(),id,page,icon,color}
}

// The reader of the log takes the first fault that it meets, so the words of the tool come after the line of the Office.
const broken=(command,r)=>Object.assign(Error(command.split(/[\\/]/).at(-1)+' ended with '+(r.status??r.signal??r.error?.code)),{words:((r.stdout??'')+(r.stderr??'')).slice(-20000)})

const holdsProgram=dir=>existsSync(dir)&&readdirSync(dir).some(name=>program.test(name))

export function wrap({root,app,out,system,browser}){
  const run=(cwd,command,...args)=>{
    const r=spawnSync(command,args,{cwd,encoding:'utf8',maxBuffer:67108864,shell:process.platform==='win32',env:{...process.env,CAPACITOR_TELEMETRY:'0'}})
    if(r.status!==0)throw broken(command,r)
  }
  const web=join(out,'www')
  const take=(from,parts=[])=>{
    for(const e of readdirSync(from,{withFileTypes:true})){
      if(e.name.startsWith('.')||e.isDirectory()&&parts.length>8)continue
      if(e.isDirectory()){if((parts.length||!left.has(e.name.toLowerCase()))&&!holdsProgram(join(from,e.name)))take(join(from,e.name),[...parts,e.name])}
      else if(e.isFile()&&kept.test(e.name)&&!notApp.test(e.name)){mkdirSync(join(web,...parts),{recursive:true});copyFileSync(join(from,e.name),join(web,...parts,e.name))}
    }
  }
  take(root)
  if(!existsSync(join(web,app.page)))throw Error('The first page is not in the app')
  // A script that stayed out would only be missed on the phone.
  const pages=(dir,parts=[])=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?pages(join(dir,e.name),[...parts,e.name]):/\.html?$/i.test(e.name)?[[...parts,e.name]]:[])
  for(const parts of pages(web))for(const [,link] of readFileSync(join(web,...parts),'utf8').matchAll(/<(?:script|link|img|source)\b[^>]*?\s(?:src|href)\s*=\s*["']?([^"'\s>?#:]+)(?=["'\s>?#])/gi)){
    const to=link.startsWith('/')?link.slice(1):join(...parts.slice(0,-1),link)
    if(existsSync(join(root,to))&&!existsSync(join(web,to)))throw Object.assign(Error('needs '+to.split(sep).join('/')+' in a folder that stays out of the app'),{settings:true})
  }
  // The toolkit wants this file, also when the app starts with another page.
  if(!existsSync(join(web,'index.html')))copyFileSync(join(web,app.page),join(web,'index.html'))
  writeFileSync(join(out,'package.json'),JSON.stringify({name:'phone-app',version:'1.0.0',private:true,dependencies:versions},null,2))
  writeFileSync(join(out,'capacitor.config.json'),JSON.stringify({appId:app.id,appName:app.name,webDir:'www',
    // Requests carry sign-in data, so nothing of them may reach the log of the phone.
    loggingBehavior:'none',backgroundColor:app.color,android:{allowMixedContent:false,webContentsDebuggingEnabled:false},ios:{webContentsDebuggingEnabled:false},
    server:{androidScheme:'https',cleartext:false,...(app.page==='index.html'?{}:{appStartPath:'/'+app.page})}},null,2))
  run(out,'npm','install','--ignore-scripts','--no-audit','--no-fund')
  run(out,'npx','cap','add',system)
  const project=join(out,system)
  if(system==='android'){
    const file=join(project,'app','src','main','AndroidManifest.xml'),text=readFileSync(file,'utf8')
    if(!text.includes('android:allowBackup="true"'))throw Error('The Android project has an unknown shape')
    writeFileSync(file,text.replace('android:allowBackup="true"','android:allowBackup="false"'))
  }
  if(app.icon)paint({root,app,project,browser,run})
  return project
}

// Every picture of the empty project is replaced by one of the same shape, so the logo of the toolkit never shows.
const pictures=/^(ic_launcher(_round|_foreground)?|splash.*|AppIcon.*)\.png$/
function paint({root,app,project,browser,run}){
  if(!browser)throw Error('No browser to draw the icon')
  const work=mkdtempSync(join(tmpdir(),'phone-icon-')),drawn=new Map()
  const icon='data:image/svg+xml;base64,'+readFileSync(join(root,app.icon)).toString('base64')
  try{
    const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):pictures.test(e.name)?[join(dir,e.name)]:[])
    for(const file of walk(project)){
      const head=readFileSync(file),width=head.readUInt32BE(16),height=head.readUInt32BE(20),name=file.split(sep).at(-1)
      const splash=name.startsWith('splash'),round=name.includes('_round'),key=[width,height,splash,round].join()
      if(!drawn.has(key)){
        const page=join(work,drawn.size+'.html'),shot=join(work,drawn.size+'.png'),shorter=Math.min(width,height)
        // A browser window has a smallest size. Android scales a larger picture down by itself, and iPhone only asks for large ones.
        const grow=Math.max(1,512/shorter),wide=Math.round(width*grow),high=Math.round(height*grow),side=Math.round(Math.min(wide,high)*(splash?0.28:1))
        writeFileSync(page,'<!doctype html><style>html,body{margin:0;height:100%;overflow:hidden;background:'+(splash?app.color:'transparent')+'}body{display:grid;place-items:center}img{width:'+side+'px;height:'+side+'px;border-radius:'+(round?'50%':splash?'22%':'0')+'}</style><img src="'+icon+'">')
        run(work,browser,'--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars','--force-device-scale-factor=1','--default-background-color=00000000','--window-size='+wide+','+high,'--user-data-dir='+join(work,'profile'),'--screenshot='+shot,pathToFileURL(page).href)
        const made=readFileSync(shot)
        if(made.readUInt32BE(16)!==wide||made.readUInt32BE(20)!==high)throw Error('The picture '+name+' came out in a wrong size')
        drawn.set(key,shot)
      }
      copyFileSync(drawn.get(key),file)
    }
  }finally{rmSync(work,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
}

const browserHere=()=>[process.env.CHROME_PATH,'google-chrome','google-chrome-stable','chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(c=>c&&spawnSync(c,['--version']).status===0)

// `step` comes from verify.mjs. The finished app lies in phone-build/, where the workflow picks it up.
// The tools for a native build are only on GitHub, so a run on another computer checks the settings and says that.
export function buildPhone(step,file,system='android',here=!!process.env.CI){
  const root=dirname(file),at=relative(step.root,file).split(sep).join('/')
  step.start(root,'phone app for '+system)
  const app=readApp(readFileSync(file,'utf8'),name=>existsSync(resolve(root,name)),name=>holdsProgram(resolve(root,name)))
  if(app.wrong)return step.fail('phone-app',at,app.wrong)
  // A package.json without packages only runs tests.
  const own=existsSync(join(root,'package.json'))?JSON.parse(readFileSync(join(root,'package.json'),'utf8')):{}
  if(own.scripts?.start||Object.keys(own.dependencies??{}).length||readdirSync(root).some(name=>name!=='package.json'&&program.test(name)))
    return step.fail('phone-app',at,'stands beside a server program. Move that program into the folder api')
  if(!here)return console.log('The settings of the phone app are right. The app itself is built on GitHub only.')
  const out=mkdtempSync(join(tmpdir(),'phone-app-')),result=join(step.root,'phone-build')
  try{
    const project=wrap({root,app,out,system,browser:browserHere()})
    mkdirSync(result,{recursive:true})
    const call=(cwd,command,...args)=>{
      const r=spawnSync(command,args,{cwd,encoding:'utf8',maxBuffer:67108864,env:{...process.env,...(process.env.JAVA_HOME_21_X64?{JAVA_HOME:process.env.JAVA_HOME_21_X64}:{})}})
      if(r.status!==0)throw broken(command,r)
    }
    if(system==='android'){
      call(project,'sh','./gradlew','assembleDebug','--no-daemon','--console=plain')
      copyFileSync(join(project,'app','build','outputs','apk','debug','app-debug.apk'),join(result,'android-trial.apk'))
    }else{
      call(join(project,'App'),'xcodebuild','-project','App.xcodeproj','-scheme','App','-configuration','Debug','-sdk','iphonesimulator','-destination','generic/platform=iOS Simulator','-derivedDataPath',join(out,'built'),'CODE_SIGNING_ALLOWED=NO','-quiet','build')
      call(join(out,'built','Build','Products','Debug-iphonesimulator'),'ditto','-c','-k','--keepParent','App.app',join(result,'iphone-simulator.zip'))
    }
    console.log('Built the '+system+' app '+app.id)
  }catch(error){
    if(error.settings)step.fail('phone-app',at,error.message)
    else step.fail('phone-build',error.message)
    if(error.words)console.log(error.words)
  }
  finally{rmSync(out,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const system=process.argv[2],root=resolve(process.argv[3]??'.')
  if(!['android','ios'].includes(system)||!existsSync(join(root,appFile)))throw Error('Usage: node ci/phone.mjs android|ios [folder with '+appFile+']')
  buildPhone({root,start:(_,what)=>console.log('> '+what),fail(code,...detail){process.exitCode=1;console.log('OFFICE_CHECK '+code,...detail)}},join(root,appFile),system,true)
}
