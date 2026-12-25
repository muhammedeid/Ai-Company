// Ready part of a phone app. The AI Office adds this file to the delivery, so nobody edits it there.
// In the installed app it sends requests and keeps sign-in data with the phone itself. In a browser it only serves a trial.
window.Phone=(()=>{
  const plugins=()=>window.Capacitor?.isNativePlatform?.()?window.Capacitor.Plugins:null
  // A browser has no safe place for sign-in data, so a trial forgets it when the page closes.
  const memory=new Map(),prefix='app_'
  let practice=null

  // `code` is one of: address, unsafe, offline, timeout. `mayBeDone` is true when a change may have reached the server although
  // no answer came back. Look for the record before the same change is sent again.
  function failure(code,message,mayBeDone=false){
    return Object.assign(Error(message),{code,mayBeDone})
  }
  const lower=headers=>Object.fromEntries(Object.entries(headers??{}).map(([name,value])=>[name.toLowerCase(),String(value)]))
  function read(data,headers){
    if(typeof data!=='string'||!/json/i.test(headers['content-type']??''))return data
    try{return JSON.parse(data)}catch{return data}
  }

  async function send(where,how,method,headers,text,timeout){
    if(how){
      const answer=await how.CapacitorHttp.request({url:where.href,method,headers,...(text===undefined?{}:{data:text}),
        // Another address must never receive the sign-in data of this one.
        disableRedirects:true,connectTimeout:timeout,readTimeout:timeout,responseType:'text'})
      return {status:answer.status,headers:lower(answer.headers),data:answer.data}
    }
    const answer=await fetch(where,{method,headers,body:text,redirect:'manual',credentials:'omit',cache:'no-store'})
    return {status:answer.status,headers:lower(Object.fromEntries(answer.headers)),data:await answer.text()}
  }

  // Answers with {status, headers, data} for every status, and with mayBeDone after an error of the server, because something in
  // between can give up although the change was saved. Throws only when no answer came.
  async function request({method='GET',url,headers={},body,timeout=20000}){
    let where
    try{where=new URL(url)}catch{throw failure('address','This is not a complete address')}
    method=method.toUpperCase()
    const text=body===undefined||typeof body==='string'?body:JSON.stringify(body)
    const trial=practice&&where.origin===practice.origin
    if(!trial&&where.protocol!=='https:')throw failure('unsafe','The address must start with https, because everybody on the way can read the rest')
    const change=!['GET','HEAD'].includes(method)
    let timer
    const late=new Promise((_,no)=>{timer=setTimeout(()=>no(failure('timeout','The server did not answer in time',change)),timeout)})
    try{
      const answer=await Promise.race([late,trial?practice.answer({method,url:where,headers:lower(headers),text}):send(where,plugins(),method,headers,text,timeout)])
      return {...answer,data:read(answer.data,answer.headers),mayBeDone:change&&answer.status>=500}
    }catch(error){
      if(error.code==='timeout'&&'mayBeDone' in error)throw error
      throw failure('offline','The server could not be reached',change)
    }finally{clearTimeout(timer)}
  }

  // Short texts that only this app on this phone can read.
  const vault={
    async get(name){
      const own=plugins()
      return own?(await own.SecureStorage.internalGetItem({prefixedKey:prefix+name,sync:false})).data??null:memory.get(name)??null
    },
    async set(name,value){
      const own=plugins()
      // 1 keeps it on this phone and out of its backups.
      if(own)await own.SecureStorage.internalSetItem({prefixedKey:prefix+name,data:String(value),sync:false,access:1})
      else memory.set(name,String(value))
    },
    // For signing out. Cookies go too, because a server may still know the person by them.
    async clear(){
      const own=plugins()
      memory.clear()
      if(!own)return
      await own.SecureStorage.internalClearItemsWithPrefix({prefix,sync:false})
      await own.CapacitorCookies?.clearAllCookies({})
    }
  }

  return {request,vault,get installed(){return !!plugins()},
    // A practice server inside the page, for trials and for learning the app. It never replaces a real address.
    practice(server){
      if(!/^https:\/\/[a-z-]+\.invalid$/.test(server.origin))throw Error('A practice server needs an address that ends in .invalid')
      practice=server
    }}
})()
