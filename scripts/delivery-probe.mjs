import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {inspect,waitForDelivery} from './delivery-ci.mjs'
import {github,failedLog} from './project-ci.mjs'

export async function probeOnce(input,get=url=>github('GET',url),logs=failedLog){
  const run=await waitForDelivery(input.slug,get,()=>{throw Error('No completed run')},()=>{})
  return inspect(input,run,get,logs)
}

if(!isMainThread&&workerData?.kind==='office-delivery-probe'){
  try{parentPort.postMessage(await probeOnce(workerData.input))}
  catch{parentPort.postMessage(null)}
}

// Only the parent may commit evidence. Never send board text to the reader.
export function readEvidence({manifest,slug,files,gated}){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{
      workerData:{kind:'office-delivery-probe',input:{manifest,slug,files,gated}},execArgv:[]
    })
    const timeout=setTimeout(()=>{reject(Error('CI timeout'));void worker.terminate()},90000)
    worker.once('message',result=>result?resolve(result):reject(Error('CI unavailable')))
    worker.once('error',reject)
    worker.once('exit',()=>{clearTimeout(timeout);reject(Error('CI reader closed'))})
  })
}
