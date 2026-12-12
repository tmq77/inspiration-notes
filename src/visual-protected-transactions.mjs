export function trackProtectedBlocks(doc,name){
  const positions=[]
  doc.descendants((node,pos)=>{
    if(node.type.name!==name)return true
    positions.push({pos,key:node.attrs.key})
    return false
  })
  return positions
}

// Check the handful of protected nodes plus the changed ranges, rather
// than traversing every paragraph and table cell for each typed character.
export function mapProtectedBlocks(tr,positions,name){
  if(!tr.docChanged)return positions
  const mapped=[],expected=new Set()
  for(const item of positions){
    const pos=tr.mapping.map(item.pos,1),node=tr.doc.nodeAt(pos)
    // The original Markdown spans can only be restored at document level.
    if(node?.type.name!==name||tr.doc.resolve(pos).depth!==0||node.attrs.key!==item.key||expected.has(pos))return null
    mapped.push({pos,key:item.key});expected.add(pos)
  }
  let valid=true
  const size=tr.doc.content.size
  for(let i=0;i<tr.mapping.maps.length&&valid;i++){
    const tail=tr.mapping.slice(i+1)
    tr.mapping.maps[i].forEach((_oldFrom,_oldTo,newFrom,newTo)=>{
      if(!valid||newTo<=newFrom)return
      const from=Math.max(0,tail.map(newFrom,-1)),to=Math.min(size,tail.map(newTo,1))
      if(from>=to)return
      tr.doc.nodesBetween(from,to,(node,pos)=>{
        if(node.type.name!==name)return valid
        if(!expected.has(pos))valid=false
        return false
      })
    })
  }
  return valid?mapped:null
}
