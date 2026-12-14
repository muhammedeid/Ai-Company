import type {Client,Snapshot} from './client'
export function fixture(data:Snapshot,plan:string):Client {
 const reject=async()=>{throw Error('409')}
 return {async read(){return structuredClone(data)},async preview({project}){
 if(data.projects.some(x=>x.id===project))throw Error('409')
 return plan
 },create:reject,update:reject,rename:reject}
}
