// What a saved build result may do by itself.
// A build says something about the delivery only on the commit that the Office sent, with its own check:
// 'gate' means that no check or commit is on record, 'commit' that the run belongs to a repository with other changes.
export const loose=ci=>!['passed','failed'].includes(ci?.status)?undefined:!ci.gate||!ci.commit?'gate':ci.mixed||ci.commit!==ci.sha?'commit':undefined

// Investigations that such a failure opened. They wait for the owner, also after a later upload or result.
export const heldBack=ci=>[...new Set([...(ci?.hold??[]),...(ci?.status==='failed'&&loose(ci)&&ci.followup&&ci.allowed!==ci.followup?[ci.followup]:[])])]

// Adds the investigation of a failed build to the board, for the specialist that the diagnosis names.
export function investigate(data,t){
  const {failure:f,run}=t.ci,id='T'+String(1+Math.max(0,...data.tasks.filter(x=>/^T\d+$/.test(x.id)).map(x=>Number(x.id.slice(1))))).padStart(3,'0')
  data.tasks.push({id,project:t.project,owner:f.owner,status:'todo',after:[...t.after],
    title:'Investigate '+t.id+' CI '+run+' ('+f.code+'). '+f.finding})
  return id
}
