// One synthetic response per row. Times were measured on the collecting host.
const agy='agy:gemini-4-hydrogen-medium'
const run='50160472479'
export const history=Object.freeze([
  ['classify','sonnet',5,5,5023],
  ['classify',agy,5,5,16878],
  ['classify','instinct',5,5,18455],
  ['retry','sonnet',8016,8016,3026],
  ['retry',agy,8016,8016,14442],
  ['retry','instinct',8016,8016,19296],
  ['implementation','sonnet',67,67,7899,run],
  ['implementation',agy,67,67,30023,run]
].map(([probe,model,passed,total,ms,run])=>Object.freeze({probe,model,passed,total,ms,run:run??null})))

export function observation(probe,model){
  return history.find(row=>row.probe===probe&&row.model===model)
}
