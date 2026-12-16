// Office Antigravity integration v1
type Connection = {
  online: () => boolean
  probe: () => Promise<boolean>
  render: (blocked:boolean, checking:boolean) => void
}

export function monitor({online,probe,render}:Connection){
  let epoch=0
  let checking=false
  function lost(){
    epoch++
    checking=false
    render(true,false)
  }
  async function retry(){
    if(checking)return
    if(!online())return lost()
    checking=true
    const attempt=++epoch
    render(true,true)
    let ok=false
    try{ok=await probe()}catch{ /* stay locked */ }
    if(attempt!==epoch)return
    checking=false
    render(!ok||!online(),false)
  }
  return {lost,retry}
}

export function installMobile(root:HTMLElement){
  const dialog=document.createElement('dialog')
  const title=document.createElement('h2')
  const note=document.createElement('p')
  const button=document.createElement('button')
  title.id='office-connection'
  dialog.className='office-disconnected'
  dialog.setAttribute('aria-labelledby',title.id)
  dialog.addEventListener('cancel',event=>event.preventDefault())
  dialog.append(title,note,button)
  document.body.append(dialog)

  const {lost,retry}=monitor({
    online:()=>navigator.onLine,
    async probe(){
      const response=await fetch('/',{credentials:location.protocol==='https:'?'same-origin':'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)})
      return response.ok && response.headers.get('content-type')?.startsWith('text/html')===true &&
        (await response.text()).includes('id="root"')
    },
    render(blocked,checking){
      root.inert=blocked
      if(!blocked){dialog.close();return}
      const ar=document.documentElement.lang==='ar'
      title.textContent=ar?'الاتصال بالمكتب مقطوع':'Office disconnected'
      note.textContent=ar?'ارجع للشبكة الخاصة وراجع حالة آخر طلب قبل ما تكرّره.':'Reconnect to the private network and check the last action before retrying.'
      button.disabled=checking
      button.textContent=checking?(ar?'جاري التحقق…':'Checking…'):(ar?'تحقق من الاتصال':'Check connection')
      if(!dialog.open)dialog.showModal()
    }
  })
  button.addEventListener('click',retry)
  window.addEventListener('offline',lost)
  window.addEventListener('online',()=>{if(dialog.open)void retry()})
  window.addEventListener('pageshow',()=>{
    if(!navigator.onLine)lost()
    else if(dialog.open)void retry()
  })
  if(!navigator.onLine)lost()
  if(window.isSecureContext && 'serviceWorker' in navigator){
    navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'})
      .catch(()=>console.warn('Offline resources unavailable.'))
  }
}
