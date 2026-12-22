import type {Project,Task} from '../dashboard/client'
import type {WorkerService} from '../rooms/Worker'
export type Report=Awaited<ReturnType<WorkerService['status']>>
export type Step={project:string;id:string;action:string;attention:boolean;reviewers?:string[];dependency?:string}
export function summarize(projects:Project[],tasks:Task[],reports:Record<string,Report>):{
  steps:Step[]
  running:{project:string;id:string;queued:number}[]
  deliveries:{project:string;id:string;title:string;owner:string;files:number;accepted:boolean}[]
}
export function suggestId(taken:string[]):string
