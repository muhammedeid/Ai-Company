import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {readSource,readable} from '../../../scripts/delivery-gate/source.mjs'

// Reads delivered scripts for mistakes before anyone reviews them, with the reader of the build on GitHub.
// It takes seconds of computing, so it runs beside the Office and never inside it. The scripts are only read.
const longest=60000

// `shared` holds files of other tasks that are published beside these. Only faults of `files` are returned.
export function readCode(files,shared=[]){
  if(!files.some(readable))return Promise.resolve([])
  return new Promise((resolve,reject)=>{
    const list=[...new Map([...shared,...files].filter(f=>/\.(html?|[cm]?js|jsx|tsx?)$/i.test(f.path)).map(({path,content})=>[path,{path,content}])).values()]
    const worker=new Worker(new URL(import.meta.url),{workerData:{kind:'office-code',list,own:files.map(f=>f.path)},execArgv:[]})
    const timeout=setTimeout(()=>{reject(Error('Reading took too long'));void worker.terminate()},longest)
    worker.once('message',resolve)
    worker.once('error',reject)
    worker.once('exit',()=>{clearTimeout(timeout);reject(Error('Reader closed'))})
  })
}

if(!isMainThread&&workerData?.kind==='office-code'){
  const ts=(await import('typescript')).default,{list,own}=workerData
  parentPort.postMessage(readSource(ts,list,path=>own.includes(path)).slice(0,20).map(f=>f.path+' line '+f.line+': '+f.text))
}
