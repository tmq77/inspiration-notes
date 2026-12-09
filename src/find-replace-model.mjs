export function literalChanges(length,ranges,insert){
  let previous=0
  return ranges.map(({from,to})=>{
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<previous||to<=from||to>length)throw new Error('查找结果已变化，请重新查找。')
    previous=to
    return {from,to,insert}
  })
}

// Replacing a run of uniformly formatted characters keeps the original
// marks. Different formatting within one hit has no unambiguous replacement.
export function uniformMarks(doc,{from,to}){
  let first=null,ambiguous=false,covered=0
  doc.nodesBetween(from,to,(node,pos)=>{
    if(!node.isText)return
    covered+=Math.min(to,pos+node.nodeSize)-Math.max(from,pos)
    if(first===null)first=node.marks
    else if(first.length!==node.marks.length||first.some((m,i)=>!m.eq(node.marks[i])))ambiguous=true
  })
  return ambiguous||covered!==to-from?null:first
}
export function confirmationMatches(previous,next){
  return Boolean(previous&&next&&['record','doc','query','replacement','count'].every(key=>previous[key]===next[key]))
}
