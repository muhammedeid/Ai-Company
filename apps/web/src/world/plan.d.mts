import type {Membership,Staff,Task} from '../dashboard/client'
import type {Report} from '../home/summary.mjs'
export type Pose='sit'|'stand'|'drink'|'play'
export type Spot={x:number;z:number;face:number;pose:Pose}
export type Point={x:number;z:number}
export type Mode='live'|'review'|'meeting'|'work'|'owner'|'free'|'off'
export type Placement={id:string;mode:Mode;spot:Spot;task?:string;project?:string;partner?:string;table?:number}
export type Moment={kind:'delivery'|'accepted';owner:string;task:string}
export const size:{width:number;depth:number}
export const desks:Record<string,Spot>
export const ownerDesk:Spot
export const door:Point
export const tables:Point[]
export const meetings:Spot[][]
export const visitors:Spot[]
export const breaks:Spot[]
export const blocks:[number,number,number,number][]
export function route(from:Point,to:Point):Point[]
export function place(input:{employees:Pick<Staff,'id'>[];tasks:Task[];rooms?:Membership[];reports?:Record<string,Report>;off?:string[]}):Record<string,Placement>
export function moments(before:Task[],after:Task[]):Moment[]
