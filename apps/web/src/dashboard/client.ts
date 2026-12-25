// Office Antigravity integration v1
import type {WorkerService} from '../rooms/Worker'
import type {Picture} from '../rooms/Pictures'
import type {RoomService,RoomPreview} from '../rooms/Room'
export type Project={id:string;brief:string;decisions?:string[];name?:string;repo?:string;archived?:boolean}
export type Membership={id:string;participants:string[];lead:string}
import type {RunService} from '../work/Run'
import type {ActivityService, Activity, Batch} from '../work/activity'
import type {Chat, History, Profile, Directory, ProfileService} from '../employees/profiles'
export const phases=['todo','doing','waiting','done'] as const
export type Phase=typeof phases[number]
export type Task={id:string;title:string;project:string;owner:string;after:string[];status:Phase;reason?:string;result?:string;route?:string;modelId?:string;acceptance?:string;rationale?:string;topics?:string[]}
export type Draft={project:string;brief:string;template:string}
export type Staff={id:string;role:string;manager:string;skill:string}
export type Snapshot={name:string;companyTag:string;boardTag:string;employees:Staff[];tasks:Task[];projects:Project[]}
export type PlanRequest={
 id:string; brief:string; lang:'ar'|'en'
 strategy:'economy'|'balanced'|'quality'|'custom'
 mode:'auto'|'hybrid'|'manual'; ai:boolean; consent:boolean
}
export type PlanTask={
 title:string; owner:string; route:string; modelId:string
 acceptance:string; reason:string; after:number[]
}
export type PlanPreview={revision:string; questions:string[]; tasks:PlanTask[]}
export type RevisionPlan={changes:{task:Task;previous:Task|null}[];revision:string}
import type {BackupService,BackupSummary} from '../settings/Backup'
import type {ProviderService} from '../Providers'
import type {LocalService,LocalModel,FoundModel} from '../settings/LocalModels'
import type {PlanSession,PlanSessionService} from '../planner/SmartPlan'
import type {GithubService} from '../settings/Github'
import type {ExampleService,ExampleShelf} from '../settings/Examples'
export interface Client {
 github?:GithubService
 local?:LocalService
 examples?:ExampleService
 providers?:ProviderService
 backup?:BackupService
 worker?:WorkerService
 reviewPlan?(id:string,approval:string,tag:string):Promise<RevisionPlan>
 rooms?:RoomService
 memberships?():Promise<Membership[]>
 manage?(id:string,body:Record<string,string|string[]>,tag:string):Promise<{id:string}>
 runs?:RunService
 planner?:{
   preview(body:PlanRequest):Promise<PlanPreview>
   commit(body:PlanRequest & Pick<PlanPreview,'revision'|'tasks'> & {approved:true;session?:string;examples?:string[]}):Promise<{id:string}>
   session?:PlanSessionService
 }
 activity?:ActivityService
 profiles?:ProfileService
 read():Promise<Snapshot>
 preview(draft:Draft):Promise<string>
 create(draft:Draft,tag:string):Promise<void>
 rename(name:string,tag:string):Promise<void>
 update(id:string,status:Phase,note:string,tag:string):Promise<void>
}
export const pending=(task:Task,tasks:Task[])=>task.after.filter(id=>!tasks.some(x=>x.id===id&&x.status==='done'))
async function transport<T>(path:string,token:string,method='GET',body?:object,tag?:string){
 const r=await fetch(path,{method,credentials:location.protocol==='https:'?'same-origin':'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(/^\/v1\/rooms\/[^/]+$/.test(path)&&(body as {provider?:string}|undefined)?.provider?.startsWith('local:')?620000:path==='/v1/local-models/test'?185000:path==='/v1/examples/add'?120000:path==='/v1/github'?30000:path.startsWith('/v1/providers/')?55000:(path.startsWith('/v1/rooms/') || path.startsWith('/v1/runs/') || path.startsWith('/v1/chat/')) && method==='POST' ? 145000 : 15000),
 headers:{...(body&&{'Content-Type':'application/json'}),...(token&&{Authorization:'Bearer '+token}),...(tag&&{'If-Match':tag})},body:JSON.stringify(body)})
 // Another save holds the board for a moment. Distinguish it from a real conflict.
 if(r.status===409&&r.headers.has('Retry-After'))throw Error('locked')
 if(!r.ok) throw Error(String(r.status))
 return {data:await r.json() as T,tag:r.headers.get('ETag')}
}
export async function connect(code:string,onExpired?:()=>void):Promise<Client>{
 let expired=false
 async function request<T>(path:string,key:string,method='GET',body?:object,tag?:string){
   if(expired)throw Error('401')
   try{return await transport<T>(path,key,method,body,tag)}
   catch(error){
     if(key&&!expired&&error instanceof Error&&error.message==='401'){
       expired=true
       onExpired?.()
     }
     throw error
   }
 }
 const token=/^\d{8}$/.test(code)?(await request<{token:string}>('/session','','POST',{code})).data.token:code
 if(!/^[a-f0-9]{64}$/.test(token)) throw Error('401')
 const base=(id:string)=>'/v1/worker/'+encodeURIComponent(id)
 // Backups move whole files, so they get longer timeouts than ordinary requests.
 async function large(path:string,timeout:number,body?:Blob){
   if(expired)throw Error('401')
   const r=await fetch(path,{method:body?'POST':'GET',credentials:location.protocol==='https:'?'same-origin':'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),
     headers:{Authorization:'Bearer '+token,...(body&&{'Content-Type':'application/json'})},body})
   if(r.status===401&&!expired){expired=true;onExpired?.()}
   if(r.status===409&&r.headers.has('Retry-After'))throw Error('locked')
   if(!r.ok)throw Error(String(r.status))
   return r
 }
 return {
 github:{
   async read(){return (await request<Awaited<ReturnType<GithubService['read']>>>('/v1/github',token)).data},
   async save(mode){return (await request<Awaited<ReturnType<GithubService['save']>>>('/v1/github',token,'POST',{mode})).data}
 },
 local:{
   async list(){return (await request<{models:LocalModel[]}>('/v1/local-models',token)).data.models},
   async find(kind,port){return (await request<{found:FoundModel[]}>('/v1/local-models/find',token,'POST',{kind,port})).data.found},
   async add(kind,port,model){return (await request<{models:LocalModel[]}>('/v1/local-models/add',token,'POST',{kind,port,model})).data.models},
   async remove(model){return (await request<{models:LocalModel[]}>('/v1/local-models/remove',token,'POST',{model})).data.models},
   async test(model){return (await request<{ms:number;reply:string}>('/v1/local-models/test',token,'POST',{model})).data}
 },
 examples:{
   async list(){return (await request<ExampleShelf>('/v1/examples',token)).data},
   async pictures(id){return (await request<{pictures:Picture[]}>('/v1/examples/pictures',token,'POST',{id})).data.pictures},
   async add(name,note,files){return (await request<ExampleShelf>('/v1/examples/add',token,'POST',{name,note,files})).data},
   async remove(id){return (await request<ExampleShelf>('/v1/examples/remove',token,'POST',{id})).data}
 },
 async providers(check){
   const result=await request<Awaited<ReturnType<ProviderService>>>(check?'/v1/providers/check':'/v1/providers',token,check?'POST':'GET',check==='antigravity'?{reconnect:check}:check?{}:undefined)
   return result.data
 },
 worker:{
   async status(id){return (await request<Awaited<ReturnType<WorkerService['status']>>>(base(id),token)).data},
   async preview(id,config){return (await request<Awaited<ReturnType<WorkerService['preview']>>>(base(id)+'/preview',token,'POST',config)).data},
   async action(id,action,body){return (await request<Awaited<ReturnType<WorkerService['status']>>>(base(id)+'/'+action,token,'POST',body)).data},
   async file(id,task,index){return (await request<{content:string}>(base(id)+'/files/'+encodeURIComponent(task)+'/'+index,token)).data.content},
   async pictures(id,task,folder){return (await request<{pictures:Picture[]}>(base(id)+'/pictures',token,'POST',{task,folder})).data.pictures},
   async example(id,task,folder,name,note){await request<{id:string}>(base(id)+'/example',token,'POST',{task,folder,name,note})},
   async page(id,task,folder,index){return (await request<{url:string}>(base(id)+'/page',token,'POST',{task,folder,index})).data.url}
 },
 rooms:{
   async checkLogin(){return (await request<{status:Awaited<ReturnType<RoomService['checkLogin']>>}>('/v1/providers/claude/check',token,'POST',{})).data.status},
   async info(id){return (await request<Awaited<ReturnType<RoomService['info']>>>('/v1/rooms/'+encodeURIComponent(id),token)).data},
   async preview(id,body){return (await request<RoomPreview>('/v1/rooms/'+encodeURIComponent(id)+'/preview',token,'POST',body)).data},
   async send(id,body){return (await request<Awaited<ReturnType<RoomService['send']>>>('/v1/rooms/'+encodeURIComponent(id),token,'POST',body)).data}
 },
 async memberships(){return (await request<{rooms:Membership[]}>('/v1/rooms',token)).data.rooms},
 async reviewPlan(id,approval,tag){return (await request<RevisionPlan>('/v1/workspace/'+encodeURIComponent(id)+'/review',token,'POST',{approval},tag)).data},
 async manage(id,body,tag){return (await request<{id:string}>('/v1/workspace/'+encodeURIComponent(id),token,'POST',body,tag)).data},
 runs:{
   async info(id){
     return (await request<Awaited<ReturnType<RunService['info']>>>('/v1/runs/'+encodeURIComponent(id),token)).data
   },
   async send(id,body){
     return (await request<Awaited<ReturnType<RunService['send']>>>('/v1/runs/'+encodeURIComponent(id),token,'POST',body)).data
   }
 },
 planner:{
   async preview(body){
     return (await request<PlanPreview>('/v1/planner/preview',token,'POST',body)).data
   },
   async commit(body){
     return (await request<{id:string}>('/v1/planner/commit',token,'POST',body)).data
   },
   session:{
     async read(){return (await request<PlanSession>('/v1/planner/session',token)).data},
     async start(body){return (await request<PlanSession>('/v1/planner/session',token,'POST',body)).data},
     async answer(ticket,answers){return (await request<PlanSession>('/v1/planner/session/answer',token,'POST',{ticket,answers})).data},
     async again(ticket){return (await request<PlanSession>('/v1/planner/session/again',token,'POST',{ticket})).data},
     async path(ticket,full){return (await request<PlanSession>('/v1/planner/session/path',token,'POST',{ticket,full})).data},
     async topics(ticket,on){return (await request<PlanSession>('/v1/planner/session/topics',token,'POST',{ticket,on})).data},
     async drop(ticket){return (await request<PlanSession>('/v1/planner/session/drop',token,'POST',{ticket})).data}
   }
 },
 activity:{
   async read(cursor){
     return (await request<Batch>('/v1/activity/'+cursor,token)).data
   },
   async revision(){
     const {tag}=await request('/v1/board',token)
     if(!tag)throw Error('428')
     return tag
   },
   async post(body,tag){
     return (await request<{event:Activity}>('/v1/activity',token,'POST',body,tag)).data.event
   }
 },
 profiles:{
   async history(id){
     return (await request<History>('/v1/chat/'+encodeURIComponent(id),token)).data
   },
   async send(id,body){
     return (await request<{message:Chat}>('/v1/chat/'+encodeURIComponent(id),token,'POST',body)).data.message
   },
   async list(){
     const {data,tag}=await request<Directory>('/v1/profiles',token)
     if(!tag)throw Error('428')
     return {...data,tag}
   },
   async change(mode,profile,etag){
     const {allowed,...body}=profile
     const preview=mode==='preview'
     const {data,tag}=await request<{profile:Profile}>(
       preview?'/v1/profiles/preview':'/v1/profiles',token,preview?'POST':'PATCH',body,etag)
     if(!tag)throw Error('428')
     return {profile:data.profile,tag}
   }
 },
 backup:{
   async download(){
     const r=await large('/v1/backup',120000)
     return {file:await r.blob(),skipped:Number(r.headers.get('X-Backup-Skipped'))||0}
   },
   async verify(file){return await (await large('/v1/backup/verify',145000,file)).json() as BackupSummary}
 },
 async read(){
 const [b,c,s]=await Promise.all([
 request<Pick<Snapshot,'tasks'|'projects'>>('/v1/board',token),
 request<{name:string}>('/v1/company',token),
 request<{employees:Staff[]}>('/v1/employees',token),
 request('/v1/approvals',token)])
 if(!b.tag||!c.tag) throw Error('428')
 return {...b.data,...c.data,...s.data,companyTag:c.tag,boardTag:b.tag}
 },
 async preview(draft){return (await request<{plan:string}>('/v1/preview',token,'POST',draft)).data.plan},
 async create(draft,tag){await request('/v1/projects',token,'POST',draft,tag)},
 async rename(name,tag){await request('/v1/company',token,'PATCH',{name},tag)},
 async update(id,status,note,tag){
 await request('/v1/tasks/'+encodeURIComponent(id),token,'PATCH',status==='waiting'||status==='done'?{status,note}:{status},tag)
 }
 }
}
