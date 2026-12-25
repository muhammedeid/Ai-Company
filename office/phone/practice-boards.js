// A practice Azure DevOps Server 2022 inside the page, only for work items. The AI Office adds this file, so nobody edits it.
// Everything in it is invented. The shapes follow the public REST description, version 7.0. The exact words and codes of a real
// server can differ, so the app shows the message that it receives and never decides by its words.
// Address: https://practice.invalid/Main
// Sign in: practice-support may create issues, practice-viewer may only read. Any other value is refused.
// A title with "server down" gets no answer and is not saved. A title with "lost answer" is saved, but its answer never arrives.
;(()=>{
  const home='https://practice.invalid/Main',open=['Support Desk','Field Service']
  const people={
    'practice-support':{id:'0f3a1c52-5b0e-4d6a-9a55-1d6f0c1b7a01',name:'Salma Practice',account:'PRACTICE\\salma',create:true},
    'practice-viewer':{id:'7be2f7c9-1c1d-4a56-8f0e-93f2ad1b5c02',name:'Omar Practice',account:'PRACTICE\\omar',create:false}
  }
  const field=(referenceName,name,type,more={})=>({referenceName,name,type,alwaysRequired:false,defaultValue:null,helpText:'',readOnly:false,allowedValues:[],...more})
  const fields=[
    field('System.Title','Title','string',{alwaysRequired:true}),
    field('System.Description','Description','html'),
    field('System.AreaPath','Area Path','treePath',{alwaysRequired:true}),
    field('System.IterationPath','Iteration Path','treePath',{alwaysRequired:true}),
    field('System.State','State','string',{alwaysRequired:true,defaultValue:'New',allowedValues:['New','In Progress','Waiting Customer','Closed']}),
    field('System.AssignedTo','Assigned To','string',{isIdentity:true,allowedValues:['Salma Practice','Omar Practice']}),
    field('Microsoft.VSTS.Common.Priority','Priority','integer',{alwaysRequired:true,defaultValue:'2',allowedValues:['1','2','3','4'],helpText:'1 means that work has stopped'}),
    field('Custom.Customer','Customer','string',{alwaysRequired:true,allowedValues:['Blue Harbor Foods','Cedar Clinics','Delta Print House','شركة النخيل للتوريدات'],helpText:'Who reported the issue'}),
    field('Custom.Channel','Reported Through','string',{alwaysRequired:true,defaultValue:'Phone',allowedValues:['Phone','Email','Branch visit','WhatsApp']}),
    field('Custom.BranchName','Branch Name','string',{helpText:'Needed when the issue was reported in a branch'}),
    field('Custom.StartedAt','Started At','dateTime'),
    field('Custom.UsersAffected','Users Affected','integer'),
    field('Custom.WorkStopped','Work Stopped','boolean',{defaultValue:'False'}),
    field('System.Id','ID','integer',{readOnly:true}),field('System.CreatedBy','Created By','string',{readOnly:true,isIdentity:true}),
    field('System.CreatedDate','Created Date','dateTime',{readOnly:true}),field('System.WorkItemType','Work Item Type','string',{readOnly:true}),
    field('System.TeamProject','Team Project','string',{readOnly:true})
  ]
  const control=name=>'<Control FieldName="'+name+'" Type="FieldControl" Label="'+fields.find(f=>f.referenceName===name).name+'" />'
  const group=(label,...names)=>'<Group Label="'+label+'">'+names.map(control).join('')+'</Group>'
  const form='<FORM><WebLayout><Page Label="Details"><Section>'+group('Description','System.Description')+'</Section><Section>'+
    group('Report','Custom.Customer','Custom.Channel','Custom.BranchName','Custom.StartedAt')+group('Impact','Microsoft.VSTS.Common.Priority','Custom.UsersAffected','Custom.WorkStopped')+'</Section></Page></WebLayout></FORM>'
  const items=[]
  let last=4180
  const identity=p=>({displayName:p.name,id:p.id,uniqueName:p.account})
  function save(project,values,person,when=new Date()){
    const id=++last
    items.push({id,rev:1,fields:{'System.Id':id,'System.WorkItemType':'Issue','System.TeamProject':project,'System.CreatedBy':identity(person),'System.CreatedDate':when.toISOString(),...values}})
    return items.at(-1)
  }
  const seed=(title,customer,hours,state)=>save('Support Desk',{'System.Title':title,'System.State':state,'System.AreaPath':'Support Desk','System.IterationPath':'Support Desk','Custom.Customer':customer,'Custom.Channel':'Phone','Microsoft.VSTS.Common.Priority':2},people['practice-support'],new Date(Date.now()-hours*3600000))
  seed('Receipt printer stops after each page','Delta Print House',50,'Closed')
  seed('شاشة الأصناف بتفتح فاضية','شركة النخيل للتوريدات',5,'In Progress')

  const json=(status,data)=>({status,headers:{'content-type':'application/json; charset=utf-8'},data:JSON.stringify(data)})
  const refuse=(status,typeKey,message,customProperties)=>json(status,{$id:'1',...(customProperties?{customProperties}:{}),innerException:null,message,typeKey,errorCode:0,eventId:3000})
  const listed=value=>json(200,{count:value.length,value})
  const link=item=>({...item,_links:{html:{href:home+'/_workitems/edit/'+item.id}},url:home+'/_apis/wit/workItems/'+item.id})
  const shown=f=>({referenceName:f.referenceName,name:f.name,alwaysRequired:f.alwaysRequired,defaultValue:f.defaultValue,helpText:f.helpText,url:home+'/_apis/wit/fields/'+f.referenceName})

  function wrong(values){
    const bad=(f,code,text)=>({fieldReferenceName:f.referenceName,fieldStatusFlags:code,errorMessage:'TF401320: Rule Error for field '+f.name+'. Error code: '+text+'.'})
    return fields.flatMap(f=>{
      const value=values[f.referenceName],empty=value===undefined||value===null||String(value).trim()===''
      // A rule that depends on another field. The definition of the type does not show it, as on a real server.
      const needed=f.alwaysRequired||f.referenceName==='Custom.BranchName'&&values['Custom.Channel']==='Branch visit'
      if(empty)return needed?[bad(f,'required, invalidEmpty','Required, InvalidEmpty')]:[]
      if(f.allowedValues.length&&!f.allowedValues.includes(String(value?.displayName??value)))return [bad(f,'hasValues, limitedToValues, invalidListValue','HasValues, LimitedToValues, InvalidListValue')]
      if(f.type==='integer'&&!/^-?\d+$/.test(String(value))||f.type==='dateTime'&&Number.isNaN(Date.parse(value)))return [bad(f,'invalidType','InvalidType')]
      if(f.referenceName==='System.Title'&&String(value).length>255)return [bad(f,'invalidTooLong','InvalidTooLong')]
      return []
    })
  }

  async function create(project,url,headers,text,person){
    if(!/^application\/json-patch\+json\b/i.test(headers['content-type']??''))return refuse(415,'VssRequestContentTypeNotSupportedException','The request needs the content type application/json-patch+json.')
    if(url.searchParams.get('bypassRules')==='true')return refuse(403,'AccessDeniedException','Bypassing the rules is not allowed for this person.')
    let steps
    try{steps=JSON.parse(text)}catch{steps=null}
    if(!Array.isArray(steps)||!steps.length||steps.some(s=>s?.op!=='add'||!/^\/fields\/[\w.]+$/.test(s.path)))return refuse(400,'VssPropertyValidationException','You must pass a valid patch document in the body of the request.')
    const values={'System.AreaPath':project,'System.IterationPath':project,...Object.fromEntries(fields.filter(f=>f.defaultValue!==null).map(f=>[f.referenceName,f.defaultValue]))}
    for(const {path,value} of steps){
      const f=fields.find(f=>'/fields/'+f.referenceName===path)
      if(!f)return refuse(400,'WorkItemTrackingFieldDefinitionNotFoundException','TF51535: Cannot find field '+path.slice(8)+'.')
      if(f.readOnly)return refuse(400,'WorkItemFieldInvalidException','The field '+f.name+' cannot be changed.')
      values[f.referenceName]=f.type==='integer'&&/^-?\d+$/.test(String(value))?Number(value):value
    }
    if(!person.create)return refuse(403,'WorkItemUnauthorizedAccessException','TF237111: The current user does not have permissions to save work items under the specified area path.')
    const errors=wrong(values)
    if(errors.length)return refuse(400,'RuleValidationException',errors[0].errorMessage,{ErrorMessage:errors[0].errorMessage,RuleValidationErrors:errors})
    if(url.searchParams.get('validateOnly')==='true')return json(200,{id:-1,rev:-1,fields:values})
    const title=String(values['System.Title'])
    if(/server down/i.test(title))throw Error('No connection')
    const item=save(project,values,person)
    if(/lost answer/i.test(title))throw Error('Connection lost')
    return json(200,link(item))
  }

  async function answer({method,url,headers,text}){
    await new Promise(done=>setTimeout(done,250))
    let person
    try{person=people[atob((headers.authorization??'').replace(/^Basic /i,'')).split(':').slice(1).join(':')]}catch{/* Not base64, so nobody is known. */}
    if(!person)return {status:401,headers:{'content-type':'text/html','www-authenticate':'Basic realm="'+home+'"'},data:'<html><body>Access denied</body></html>'}
    const parts=url.pathname.split('/').filter(Boolean).map(decodeURIComponent),version=url.searchParams.get('api-version')??''
    const at=parts.indexOf('_apis'),project=at===2?parts[1]:'',path=parts.slice(at+1).join('/').toLowerCase()
    if(parts[0]!=='Main'||at<1||at>2)return refuse(404,'HttpException','The page was not found.')
    if(!version&&method!=='GET')return refuse(400,'VssVersionNotSpecifiedException','No api-version was supplied for the '+method+' request.')
    if(version&&!(parseFloat(version)<=7))return refuse(400,'VssVersionOutOfRangeException','The requested version '+version+' of the resource is out of range for this server. The latest version supported is 7.0.')
    if(path==='connectiondata'){
      if(!/-preview/.test(version))return refuse(400,'VssInvalidPreviewVersionException','The requested version of the resource is under preview. The -preview flag must be supplied in the api-version.')
      return json(200,{authenticatedUser:{id:person.id,providerDisplayName:person.name,isActive:true,properties:{Account:{$type:'System.String',$value:person.account}}},instanceId:'5d1f9b0a-0000-4000-8000-000000000001'})
    }
    if(path==='projects'&&method==='GET')return listed(open.map((name,i)=>({id:'5d1f9b0a-0000-4000-8000-00000000010'+i,name,state:'wellFormed',visibility:'private'})))
    if(path==='wit/workitems'&&method==='GET'){
      const ids=(url.searchParams.get('ids')??'').split(',').map(Number),wanted=url.searchParams.get('fields')?.split(',')
      if(ids.length>200)return refuse(400,'VssPropertyValidationException','Ask for at most 200 work items.')
      const found=ids.map(id=>items.find(i=>i.id===id))
      if(found.some(i=>!i))return refuse(404,'WorkItemUnauthorizedAccessException','TF401232: A work item does not exist, or you do not have permissions to read it.')
      return listed(found.map(i=>link(wanted?{...i,fields:Object.fromEntries(wanted.filter(name=>name in i.fields).map(name=>[name,i.fields[name]]))}:i)))
    }
    if(!open.includes(project))return refuse(404,'ProjectDoesNotExistWithNameException','TF200016: The following project does not exist: '+project+'.')
    if(path==='wit/fields')return listed(fields.map(({referenceName,name,type,readOnly,isIdentity=false,allowedValues})=>({referenceName,name,type,readOnly,isIdentity,isPicklist:allowedValues.length>0&&!isIdentity,usage:'workItem'})))
    if(path==='wit/workitemtypes/issue')return json(200,{name:'Issue',referenceName:'Practice.Issue',description:'A problem that a customer reported',color:'B4009E',isDisabled:false,
      icon:{id:'icon_traffic_cone'},xmlForm:form,fields:fields.map(shown),fieldInstances:fields.map(shown),
      states:[['New','b2b2b2','Proposed'],['In Progress','007acc','InProgress'],['Waiting Customer','ff9d00','InProgress'],['Closed','339933','Completed']].map(([name,color,category])=>({name,color,category}))})
    if(path==='wit/workitemtypes/issue/fields'){
      const all=/allowedvalues|all/i.test(url.searchParams.get('$expand')??'')
      return listed(fields.map(f=>({...shown(f),...(all?{allowedValues:f.allowedValues}:{})})))
    }
    if(/^wit\/classificationnodes\/(areas|iterations)$/.test(path))return json(200,{id:1,name:project,structureType:path.endsWith('areas')?'area':'iteration',hasChildren:true,path:'\\'+project,children:['First Line','Branches'].map((name,i)=>({id:i+2,name,hasChildren:false,path:'\\'+project+'\\'+name}))})
    if(path==='wit/workitems/$issue'&&method==='POST')return create(project,url,headers,text,person)
    if(path==='wit/wiql'&&method==='POST'){
      let query=''
      try{query=JSON.parse(text).query??''}catch{/* Answered below. */}
      if(!/^\s*select\b[\s\S]+\bfrom\s+workitems\b/i.test(query))return refuse(400,'SyntaxErrorException','TF51006: The query statement is missing a FROM clause.')
      const mine=/\[System\.CreatedBy\]\s*=\s*@me/i.test(query),title=query.match(/\[System\.Title\]\s*(?:=|contains)\s*'((?:[^']|'')*)'/i)?.[1].replaceAll("''","'").toLowerCase()
      const found=items.filter(i=>i.fields['System.TeamProject']===project&&(!mine||i.fields['System.CreatedBy'].id===person.id)&&(!title||String(i.fields['System.Title']).toLowerCase().includes(title))).reverse()
      return json(200,{queryType:'flat',asOf:new Date().toISOString(),workItems:found.slice(0,Number(url.searchParams.get('$top'))||200).map(i=>({id:i.id,url:home+'/_apis/wit/workItems/'+i.id}))})
    }
    return refuse(404,'HttpException','The practice server does not know this address: '+method+' '+url.pathname)
  }
  window.Phone.practice({origin:'https://practice.invalid',answer})
})()
