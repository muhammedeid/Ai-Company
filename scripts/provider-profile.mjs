import {lstatSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

function invalid(){throw Error('Invalid Office provider profile or conflicting flags')}
function validate(value){
  if(!value||Object.keys(value).length!==4||!['agy','claude','instinct','version'].every(key=>Object.hasOwn(value,key))||
    value.version!==1||typeof value.claude!=='boolean'||typeof value.instinct!=='boolean'||
    !(value.agy===null||(typeof value.agy==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(value.agy)&&
      !/^(?:sk-|gh[pousr]_|github_pat_|AIza)|^[a-f0-9]{40,}$/i.test(value.agy))))invalid()
  return value
}

export function profileFromFlags(flags){
  const profile={version:1,claude:false,instinct:false,agy:null}
  for(const flag of flags){
    if(flag==='--claude'&&!profile.claude)profile.claude=true
    else if(flag==='--instinct'&&!profile.instinct)profile.instinct=true
    else if(flag.startsWith('--agy=')&&profile.agy===null)profile.agy=flag.slice(6)
    else invalid()
  }
  return validate(profile)
}

function location(root,create){
  const dir=join(root,'.local')
  if(create)mkdirSync(dir,{recursive:true})
  if(!lstatSync(dir).isDirectory())invalid()
  return join(dir,'providers.json')
}

export function saveProfile(root,flags){
  const profile=profileFromFlags(flags)
  writeFileSync(location(root,true),JSON.stringify(profile,null,2)+'\n',{flag:'wx',mode:0o600})
}

export function launchArgs(root,args,env){
  if(!args.includes('--profile'))return args
  const actions=args.filter(arg=>arg!=='--profile')
  if(actions.length!==args.length-1||!actions.length||actions.some(a=>!['--check','--start'].includes(a)))invalid()
  const file=location(root,false)
  const stat=lstatSync(file)
  if(!stat.isFile()||stat.size>1024)invalid()
  const raw=readFileSync(file,'utf8')
  let profile
  try{profile=validate(JSON.parse(raw))}catch{invalid()}
  // Explicit profiles replace inherited enable flags. Leave login and path settings alone.
  env.AI_COMPANY_ENABLE_CLAUDE='0'
  env.AI_COMPANY_ENABLE_INSTINCT='0'
  env.AI_COMPANY_ENABLE_AGY='0'
  delete env.AI_COMPANY_AGY_MODEL
  if(profile.claude)actions.push('--claude')
  if(profile.instinct)actions.push('--instinct')
  if(profile.agy)actions.push('--agy='+profile.agy)
  return actions
}
