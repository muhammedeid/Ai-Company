const deliveryCI=['ci-track','ci-sync'].includes(process.argv[2])?await import('./delivery-ci.mjs'):null
const recover=process.argv[2]==='recover'?(await import('./ci-recovery.mjs')).recover:null
import { entry, requireThat } from './common.mjs'
import { addTask, board, charter, describe, seed, setTask, validate } from './workflow.mjs'

const usage = `node scripts/board.mjs
  ci-track PROJECT TASK
  ci-sync PROJECT TASK RUN_ID
  recover PROJECT TASK
  list [PROJECT]
  preview PROJECT TEMPLATE "Brief"
  new PROJECT TEMPLATE "Brief"
  Templates: api, web, mobile, fullstack, devops
  add ROLE "Title" [PROJECT] [ID,ID]
  set ID todo|doing
  set ID waiting "Reason"
  done ID "Result and evidence"
  seed`
entry(() => {
  const [cmd='list',...args] = process.argv.slice(2)
  const [id,state,note] = args
  if(cmd==='ci-track'&&args.length===2)return console.log(JSON.stringify(deliveryCI.track(id,state),null,2))
  if(cmd==='ci-sync'&&args.length===3&&/^[1-9]\d*$/.test(note))return console.log(deliveryCI.syncCI(id,state,Number(note)))
  if(cmd==='recover'&&args.length===2)return console.log(recover(...args))
  const manual={
    before(data){
      const task=data.tasks.find(x=>x.id===id)
      requireThat(!task?.ci&&!(task?.status==='waiting'&&task.reason?.startsWith('Review projects/')),
        'Use worker review and owner acceptance for this delivery.')
    },after(){}
  }
  let t
  if (['preview','new'].includes(cmd) && args.length === 3) return console.log(charter(id,state,note,cmd === 'preview'))
  if (cmd === 'list' && args.length <= 1) {
    const data = validate(board())
    const tasks = data.tasks.filter(x => !id || x.project === id)
    console.log(tasks.map(x => describe(data,x)).join('\n') || 'No matching tasks.')
    return
  }
  if (cmd === 'seed' && !args.length) return console.log(seed())
  if (cmd === 'add' && args.length >= 2 && args.length <= 4) t = addTask(...args)
  else if (cmd === 'done' && args.length === 2) t = setTask(id, 'done', state,manual)
  else if (cmd === 'set' && ['todo','doing','waiting','done'].includes(state)) {
    requireThat(args.length === (['waiting','done'].includes(state) ? 3 : 2), usage)
    t = setTask(id, state, note,manual)
  } else if (cmd === '--help') return console.log(usage)
  else throw Error(usage)
  console.log(describe(board(),t))
})
