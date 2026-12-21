type Input={id:string;owner:string;provider:string;after:string[]}
type Step=Omit<Input,'after'>&{number:number;level:number;inputs:string[];waits:number[]}
export function executionPlan(queue:readonly Input[]):{
  steps:Step[];saved:number;calls:number;tasks:number
  providers:{name:string;count:number}[];independent:number[][]
}|null
