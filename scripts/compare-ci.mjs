// No provider calls. The smoke prompt is only for connectivity.
import {decide} from '../apps/api/src/routing.mjs'
import {pathToFileURL} from 'node:url'

const cases=['error CS1002','error TS2322','error NETSDK1045','invalid column name','AssertionError']
const labels=['backend-compile','frontend-compile','build-infrastructure','sql-schema','integration-test']
export const prompt='Return only a JSON array of classifications for these five synthetic CI errors in order. Use '+labels.slice(0,4).join(', ')+' or '+labels[4]+'. Errors: '+cases.join(', ')+'.'
const order=[2,4,0,3,1]
export const comparisonPrompt=prompt.replace(cases.join(', '),order.map(i=>cases[i]).join(', '))
export function grade(text,question=prompt){
  if(question!==prompt&&question!==comparisonPrompt)throw Error('Unknown question')
  let result
  try{result=JSON.parse(text)}catch{return {valid:false}}
  if(!Array.isArray(result)||result.length!==cases.length||result.some(x=>!labels.includes(x)))return {valid:false}
  const expected=question===prompt?labels:order.map(i=>labels[i])
  return {valid:true,correct:result.filter((v,i)=>v===expected[i]).length,total:cases.length}
}
export function preview(providers,shared=false){
  return decide({owner:'devops-engineer',title:'Classify five synthetic CI errors',acceptance:'Return five labels in order'},providers,{shared,opus:false,claudeLimit:1},0)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(prompt)
  console.log('Offline routing preview assuming both providers are enabled:',preview(['instinct','sonnet'],true))
}
