type Translate=(ar:string,en:string)=>string
type Count={controls:number;fields:number;left:number}
export type Tried={desktop?:Count;phone?:Count;keyboard?:number;disk?:boolean;motion?:boolean;cut?:boolean}
// The API adds the last four to a check that the Office ran on the current version of the page.
export type Check={page?:string;about:string;steps:{do:string;id:string;text?:string}[];ran?:boolean;step?:number;sees?:string;text?:string}
export function apart(text:string):string
export function finding(line:string,t:Translate,many?:boolean):string
export function things(t:Translate,n:number):string
export function deeds(item:{tried?:Tried;proof?:Check[]},t:Translate):{done:string[];unsure:string[]}
export function met(check:Check,t:Translate):string
