// A small sample for the tests of the Office. It creates one issue on the practice server.
const find=id=>document.getElementById(id)
find('place').textContent=Phone.installed?'Installed app':'Trial in a browser'
find('send').addEventListener('click',async()=>{
  const button=find('send'),result=find('result')
  button.disabled=true
  result.textContent='Sending'
  try{
    const answer=await Phone.request({method:'POST',url:'https://practice.invalid/Main/Support%20Desk/_apis/wit/workitems/$Issue?api-version=7.0',
      headers:{Authorization:'Basic '+btoa(':practice-support'),'Content-Type':'application/json-patch+json'},
      body:[{op:'add',path:'/fields/System.Title',value:find('subject').value},{op:'add',path:'/fields/Custom.Customer',value:'Cedar Clinics'}]})
    result.textContent=answer.status===200?'Issue '+answer.data.id+' was created':answer.data.message
  }catch(error){
    result.textContent=error.mayBeDone?'No answer came. The issue may have been created.':'The server could not be reached.'
  }finally{button.disabled=false}
})
