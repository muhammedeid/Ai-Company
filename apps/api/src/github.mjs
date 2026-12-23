import {existsSync} from 'node:fs'
import {change,json,path} from '../../../scripts/common.mjs'
import {directory} from './artifacts.mjs'

// The owner connects a GitHub account once. Each mandate still states whether it may upload.
const file='office/memory/private/github.json'
export const modes=['off','ask','auto']
export function githubSettings(){
  const saved=existsSync(path(file))?json(file):{}
  return modes.includes(saved.mode)&&/^[a-z\d-]+$/i.test(saved.account??'')?{mode:saved.mode,account:saved.account}:{mode:'off',account:''}
}

export function registerGithub(app,{check,account}){
  let busy=false
  app.get('/v1/github',()=>githubSettings())
  app.post('/v1/github',async req=>{
    const {mode}=req.body??{}
    check(modes.includes(mode)&&Object.keys(req.body).length===1)
    check(!busy,409)
    let login=''
    if(mode!=='off'){
      busy=true
      try{
        const found=await (account??(await import('../../../scripts/delivery-publish.mjs')).accountApart)().catch(()=>({status:'signed-out'}))
        if(found.status!=='ready')return {...githubSettings(),status:found.status??'signed-out'}
        login=found.account
      }finally{busy=false}
    }
    directory(['office','memory','private'])
    change(file,data=>{Object.assign(data,{version:1,mode,account:login})},{})
    return {...githubSettings(),status:'ready'}
  })
}
