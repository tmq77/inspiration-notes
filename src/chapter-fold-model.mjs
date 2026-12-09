export function foldSections(rows){
  const candidate=[]
  const stack=[]
  for(let i=rows.length-1;i>=0;i--){
    if(!rows[i].level)continue
    while(stack.length&&rows[stack.at(-1)].level>rows[i].level)stack.pop()
    let cut=stack.at(-1)??rows.length
    if(cut<rows.length&&rows[cut-1]?.anchor)cut--
    if(i+1<cut)candidate.push([i,{from:i+1,to:cut}])
    stack.push(i)
  }
  return new Map(candidate.reverse())
}
export function foldVisibility(sections,closed){
  const hidden=new Map()
  for(const [key,{from,to}] of sections){
    if(!closed.has(key))continue
    for(let i=from;i<to;i++){
      if(hidden.has(i))hidden.get(i).push(key)
      else hidden.set(i,[key])
    }
  }
  return hidden
}
