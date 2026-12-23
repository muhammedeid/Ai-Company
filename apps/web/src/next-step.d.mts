import type {Snapshot} from './dashboard/client'
import type {WorkerService} from './rooms/Worker'

export function nextStep(project:string,tasks:Snapshot['tasks'],report:Awaited<ReturnType<WorkerService['status']>>|undefined,only?:string):{id:string;action:string;reviewers?:string[];dependency?:string}|null
export function delegated(report:Awaited<ReturnType<WorkerService['status']>>|undefined,id:string):boolean
export const priority:string[]
export function waitingKind(reason?:string):''|'delivery'|'reply'
