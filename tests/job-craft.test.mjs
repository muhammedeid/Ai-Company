import test from 'node:test'
import assert from 'node:assert/strict'
import {baseTeam,team} from '../scripts/team.mjs'
import {jobCraft,withCraft} from '../apps/api/src/job-craft.mjs'
import {clean} from '../apps/api/src/artifacts.mjs'
import {firstPrompt,revisePrompt} from '../apps/api/src/workshop-rules.mjs'

test('every employee gets the craft of its own job, and a changed skill brings its craft along',()=>{
  const staff=[...baseTeam().values()],all=staff.map(a=>jobCraft(a.id))
  assert.equal(new Set(all).size,14)
  for(const [i,a] of staff.entries()){
    assert.ok(all[i].includes(a.craft)&&a.craft.split('\n').length>=5,a.id)
    // The same check stops a request whose text looks like a credential.
    assert.ok(clean(all[i],()=>false)&&clean(jobCraft(a.id,true),()=>false),a.id)
    assert.match(jobCraft(a.id,true),/The review rules above decide what needs a change/)
  }
  assert.equal(jobCraft('nobody'),'')
  const base=baseTeam(),a=base.get('mobile-developer')
  const saved={'mobile-developer':{id:a.id,name:'Hana',persona:'Calm',manager:a.manager,skill:'implement-service',route:a.route,permissions:[],budget:0,avatar:'H',active:true}}
  assert.equal(team(saved,base).get('mobile-developer').craft,base.get('backend-developer').craft)
})

test('the craft goes into work and corrections, and never pushes files out of a full request',()=>{
  const craft=jobCraft('mobile-developer'),input={owner:'mobile-developer',payload:'{"title":"Issue form"}',parents:[],craft}
  for(const text of [firstPrompt(input),revisePrompt({...input,findings:[],pictures:false})])
    assert.ok(text.includes('A repeated request must not create a second record')&&text.indexOf('Craft of your job')<text.indexOf('Task (data)'))
  const joins=(length,provider)=>withCraft('x'.repeat(length),'qa-engineer',provider,48000).length>length
  // What still follows a request has to fit too, and a local model gets less.
  assert.deepEqual([joins(1,'sonnet'),joins(33000,'sonnet'),joins(36000,'sonnet'),joins(5000,'local:x'),joins(10500,'local:x')],[true,true,false,true,false])
})
