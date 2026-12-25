import {team} from '../../../scripts/team.mjs'

// How a strong person in this job works. The text belongs to the skill that the employee has, in office/skills/*/CRAFT.md.
// Until 2026-12-25 only the name of the role reached the model, so a better skill file changed nothing.
export function jobCraft(owner,judging=false){
  const craft=team().get(owner)?.craft
  if(!craft)return ''
  return '\nCraft of your job. '+(judging?
    'Use it to find real faults faster. The review rules above decide what needs a change. That one of these points is not followed is by itself no reason to ask for one.':
    'It raises the quality of what the task asks for and never adds scope. The criteria, the agreed decisions, the changes of the owner and the limits of this answer come first. Leave out what does not fit this task.')+'\n'+craft
}
// A long request keeps its files. The craft joins only where there is room for it and for what may still follow: a second look of
// the tester, or the new files of an extension. A model on the owner's computer gets less, because a long request can lose its start there.
export const spare=12000
export const withCraft=(prompt,owner,provider,most,judging)=>{
  const text=jobCraft(owner,judging)
  return prompt.length+text.length+spare<=(provider.startsWith('local:')?Math.min(most,20000):most)?prompt+text:prompt
}
