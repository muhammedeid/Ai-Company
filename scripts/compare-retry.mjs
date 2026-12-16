import ts from 'typescript'
import {pathToFileURL} from 'node:url'
import {createInterface} from 'node:readline/promises'
import {ask} from '../apps/api/src/chat.mjs'
import {agyProvider,checkAgy,completeAgy} from '../apps/api/src/antigravity.mjs'
import {enableClaude,checkClaudeLogin,completeClaude} from '../apps/api/src/claude.mjs'

const task='Write one JavaScript boolean expression for a synthetic CI retry gate. Retry only when cancelled is false and attempts (integer starting at 1) is below 3 and either status (integer HTTP code) is 429 or 500 through 599 inclusive, or timeout is true. Both flags are booleans. Use only these four identifiers, decimal integer literals, true, false, parentheses and operators ! && || === !== < <= > >=. Return the expression alone without markdown or semicolon.'
export const prompt='Role: qa-engineer\n'+task
const operators=new Map([
  ['&&',(a,b)=>a&&b],['||',(a,b)=>a||b],['===',(a,b)=>a===b],['!==',(a,b)=>a!==b],
  ['<',(a,b)=>a<b],['<=',(a,b)=>a<=b],['>',(a,b)=>a>b],['>=',(a,b)=>a>=b]
])
// Only construct predicates from an allowlist. Never execute generated source.
function parse(text){
  if(typeof text!=='string'||text.length>512||!/^[a-z0-9 ()!&|=<>\r\n\t]+$/.test(text))throw Error()
  const file=ts.createSourceFile('answer.js',text,ts.ScriptTarget.Latest)
  const [stmt]=file.statements
  if(file.parseDiagnostics.length||file.statements.length!==1||!ts.isExpressionStatement(stmt))throw Error()
  function visit(n){
    const raw=n.getText(file)
    if(ts.isIdentifier(n)&&['cancelled','attempts','status','timeout'].includes(raw))return row=>row[raw]
    if(ts.isNumericLiteral(n)&&/^(0|[1-9][0-9]*)$/.test(raw))return ()=>Number(raw)
    if(raw==='true'||raw==='false')return ()=>raw==='true'
    if(ts.isParenthesizedExpression(n))return visit(n.expression)
    if(ts.isPrefixUnaryExpression(n)&&n.operator===ts.SyntaxKind.ExclamationToken){
      const operand=visit(n.operand)
      return row=>!operand(row)
    }
    if(ts.isBinaryExpression(n)){
      const op=operators.get(n.operatorToken.getText(file))
      if(op){
        const left=visit(n.left),right=visit(n.right)
        return row=>op(left(row),right(row))
      }
    }
    throw Error()
  }
  return visit(stmt.expression)
}
export function gradeRetry(text){
  let predicate
  try{predicate=parse(text)}catch{return {valid:false}}
  let correct=0,total=0,missed=0,unwanted=0,nonBoolean=0
  for(let status=100;status<=600;status++)
    for(const attempts of [1,2,3,4])
      for(const timeout of [true,false])
        for(const cancelled of [true,false]){
          const expected=cancelled||attempts>=3?false:timeout||status===429||(status>=500&&status<600)
          const actual=predicate({status,attempts,timeout,cancelled})
          if(typeof actual!=='boolean')nonBoolean++
          else if(actual===expected)correct++
          else if(expected)missed++
          else unwanted++
          total++
        }
  return {valid:true,correct,total,missed,unwanted,nonBoolean}
}

const model='gemini-4-hydrogen-medium'
const agy='agy:'+model
const providers={
  instinct:{name:'Instinct (shared Telegram bot)',send:()=>ask(fetch,null,'qa-engineer',task,()=>{})},
  agy:{name:agy,check:()=>agyProvider()===agy?checkAgy():'unavailable',send:()=>completeAgy({provider:agy,prompt,consent:true})},
  claude:{name:'Claude Sonnet',check:()=>checkClaudeLogin(),system:'Reply only with text. Never perform actions or claim to have run tools.',send:()=>completeClaude({modelId:'sonnet',prompt,consent:true})}
}
export async function runChallenge(routes,question,log=console.log){
  for(const route of routes){
    log(route.name)
    if(route.check&&await route.check()!=='signed-in')throw Error()
    if(route.system)log(route.system)
    log(prompt)
    if(await question('Confirm included quota and no extra spending. Type SEND for one request to '+route.name+' or Enter to stop: ')!=='SEND')return
    const start=performance.now()
    const answer=await route.send()
    const elapsed=Math.round(performance.now()-start)
    const result=gradeRetry(answer)
    log(route.name,elapsed+' ms',result.valid?result.correct+'/'+result.total+' | missed '+result.missed+' | unwanted '+result.unwanted+' | non-boolean '+result.nonBoolean:'Invalid expression')
  }
}
async function main(args){
  if(!args.length){console.log('Offline preview',prompt);return}
  const [flag,target]=args
  if(flag!=='--run'||args.length>2||(target!==undefined&&!Object.hasOwn(providers,target))||
     !process.stdin.isTTY||!process.stdout.isTTY)throw Error()
  process.env.AI_COMPANY_ENABLE_AGY='1'
  process.env.AI_COMPANY_AGY_MODEL=model
  enableClaude()
  const rl=createInterface({input:process.stdin,output:process.stdout})
  try{await runChallenge(target?[providers[target]]:Object.values(providers),q=>rl.question(q))}
  finally{rl.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch(()=>{
    console.error('Stopped. Check --run [instinct|agy|claude], terminal, provider login and quota. No automatic retry.')
    process.exitCode=1
  })
