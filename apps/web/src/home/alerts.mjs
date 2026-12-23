export const inBatch=state=>state==='running'||state==='stopping'

// Projects whose batch ended between two {project: state} observations. A project
// seen for the first time, or missing from the current one, is never reported.
export function ended(previous,current){
  return Object.keys(current).filter(id=>inBatch(previous[id])&&!inBatch(current[id]))
}
