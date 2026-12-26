// Rows carry the exact render-assigned ID, including the duplicate suffix.
// Source line numbers from markdown-it are zero-based.
export function chapterSnapshot(rows,elements){
  return rows.filter(row=>Number.isSafeInteger(row.line)&&row.line>=0&&elements.has(row.id))
    .map(row=>({line:row.line+1,el:elements.get(row.id),
      key:JSON.stringify(row.anchor?['anchor',row.anchor]:['heading',row.depth??0,row.parents??[],row.label??''])}))
}
export function projectChapterScroll(points,origin,y,leftEnd,rightEnd){
  // At fractional display scales the reported scroll range can round to 1px.
  // Its top and bottom are indistinguishable within the sync tolerance.
  if(!points.length||leftEnd<2||rightEnd<2)return null
  const other=origin==='left'?'right':'left'
  const fromEnd=origin==='left'?leftEnd:rightEnd,toEnd=origin==='left'?rightEnd:leftEnd
  if(y<=0)return 0
  if(y>=fromEnd-1)return toEnd
  // Interpolate only *between corresponding headings*, never by the global
  // position unless the entire note really is a single chapter.
  let lo=0,hi=points.length
  while(lo<hi){
    const m=(lo+hi)>>>1
    if(points[m][origin]<=y)lo=m+1
    else hi=m
  }
  const prev=points[lo-1]??{left:0,right:0}
  const next=points[lo]??{left:leftEnd,right:rightEnd}
  const t=(y-prev[origin])/(Math.min(fromEnd,next[origin])-prev[origin])
  const result=Math.min(toEnd,prev[other])+t*(Math.min(toEnd,next[other])-Math.min(toEnd,prev[other]))
  return Math.max(0,Math.min(toEnd,Math.round(result)))
}


export function rightChapterIntent(rows,y,end){
  if(y<=1)return {edge:'top'}
  if(y>=end-1)return {edge:'bottom'}
  const index=rows.findLastIndex(row=>row.right<=y)
  const row=rows[index]
  if(!row||rows.filter(other=>other.key===row.key).length!==1)return null
  const after=Math.min(end,rows[index+1]?.right??end)
  return after>row.right?{key:row.key,fraction:(y-row.right)/(after-row.right)}:null
}
export function restoreRightChapterIntent(rows,intent,end){
  if(!intent)return null
  if(intent.edge==='top')return 0
  if(intent.edge==='bottom')return end
  const index=rows.findIndex(row=>row.key===intent.key)
  if(index<0||rows.findLastIndex(row=>row.key===intent.key)!==index)return null
  const before=Math.min(end,rows[index].right),after=Math.min(end,rows[index+1]?.right??end)
  return Math.round(before+intent.fraction*(after-before))
}
