// A short AGENTS.md for the repository of a project, so that another tool or person can go on without the Office.
// It names only commands that the build of each push really runs, and never the brief or the words of the owner.
const head='Written by the AI Office and renewed with each upload.'
export const guides=['AGENTS.md','CLAUDE.md']
const pointer='@AGENTS.md\n'
export const written=(name,text)=>name==='AGENTS.md'?text.includes('\n'+head):text===pointer

const folder=path=>path.split('/').slice(0,-1).join('/'),place=dir=>dir?'`'+dir+'`':'the top folder'
const file=path=>path.split('/').at(-1),few=list=>list.slice(0,6).map(p=>'`'+p+'`').join(', ')+(list.length>6?' and '+(list.length-6)+' more':'')

// `open` reads one file of the repository, and `checks` says whether a tester left browser checks.
export function guide(name,paths,open,checks){
  const all=[...paths].sort(),of=pattern=>all.filter(p=>pattern.test(p))
  const packages=of(/(^|\/)package\.json$/).flatMap(path=>{try{return [{dir:folder(path),lock:all.includes(path.replace('package.json','package-lock.json')),scripts:JSON.parse(open(path)).scripts??{}}]}catch{return []}})
  const dotnet=of(/\.csproj$/i),python=of(/\.py$/i),pages=of(/\.html?$/i),rows=[],more=[]
  const untried=' (the build does not try it)'
  for(const {dir,lock,scripts} of packages){
    rows.push([dir,'npm '+(lock?'ci':'install')+' --ignore-scripts'])
    if(scripts.build)rows.push([dir,'npm run build'])
    if(scripts.test&&!/no test specified/.test(scripts.test))rows.push([dir,'npm test'])
    for(const script of ['dev','start'])if(scripts[script])more.push('`npm '+(script==='start'?'start':'run dev')+'` in '+place(dir)+untried)
  }
  for(const path of dotnet){
    rows.push([folder(path),'dotnet build '+file(path)])
    let text=''
    try{text=open(path)}catch{/* It is built anyway. */}
    if(/Microsoft\.NET\.Test\.Sdk/i.test(text))rows.push([folder(path),'dotnet test '+file(path)])
  }
  if(packages.some(p=>p.lock))more.push('`npm install` in place of `npm ci` when npm says that the lock file does not fit `package.json`')
  const plain=pages.length>0&&!packages.length&&!dotnet.length&&!python.length
  return ['# '+name,'',head+' Change it on GitHub to keep your own text: the Office then leaves it alone.','',
    '## What is here','',
    ...(pages.length?['- Pages: '+few(pages)+(plain?'. There is no build step, so open them in a browser.':'.')]:[]),
    ...(packages.length?['- Node.js 22 in '+packages.slice(0,6).map(p=>place(p.dir)).join(', ')+'.']:[]),
    ...(dotnet.length?['- .NET: '+few(dotnet)+'.']:[]),
    ...(python.length?['- Python: '+few(python)+'. The build reads these files for mistakes and types and does not run them.']:[]),
    ...(all.includes('README.md')?['- `README.md` explains the product.']:[]),'',
    '## Commands','',
    'The build runs these on every push. They work for a version when its run of `Delivery checks` on GitHub is green.','',
    ...rows.map(([dir,command])=>'- In '+place(dir)+': `'+command+'`'),
    '- In the top folder: `node ci/verify.mjs`. It runs the whole build, needs '+['Node.js 22',...(pages.length?['Chrome']:[]),...(dotnet.length?['the .NET SDK']:[]),...(python.length?['Python 3']:[])].join(', ')+(pages.length?', where `CHROME_PATH` can name the program,':'')+' and downloads its checkers.',
    ...(more.length?['','Also useful: '+more.join(', ')+'.']:[]),'',
    '## Rules','',
    '- The build stops at a mistake in the code, a wrong type, a package with a known serious hole and a code file that no check reaches.',
    ...(pages.length?['- It opens each page at 390 and 1280 pixels. A script error, a missing file or sideways scrolling fails.']:[]),
    ...(checks?['- `ci/acceptance.json` holds browser checks that find elements by id. Keep the ids, and ask the Office when a check has to change.']:[]),
    '- Do not edit `ci/` or `.github/workflows/delivery-check.yml`. The Office replaces them.',
    '- The Office does not overwrite a file that somebody changed here. It stops the upload and asks its owner.',
    '- Never commit a password, token or key.',''].join('\n')
}
export const pointers=text=>({'AGENTS.md':text,'CLAUDE.md':pointer})
