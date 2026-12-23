import type {PlanTask} from '../dashboard/client'
import type {Provider} from '../Providers'
type Target=Pick<PlanTask,'route'|'modelId'>
type Row=Pick<Provider,'id'|'enabled'|'models'>
export type Missing={index:number;name:string;connected:boolean;fix:Target|null}
export function missing(tasks:Target[],rows:Row[]):Missing[]
