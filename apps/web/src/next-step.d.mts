import type {Snapshot} from './dashboard/client'
import type {WorkerService} from './rooms/Worker'

export function nextStep(project:string,tasks:Snapshot['tasks'],report:Awaited<ReturnType<WorkerService['status']>>|undefined):{id:string;action:string;reviewers?:string[];dependency?:string}|null
export const priority:string[]
