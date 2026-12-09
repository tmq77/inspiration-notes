const identity=row=>JSON.stringify([row.depth,row.label,row.anchor??null])
const stopAt=750000

export function chapterSections(text,parse){
 if(!text||text.length>stopAt)return []
 const tokens=parse(text),lines=[0]
 for(let i=0;i<text.length;i++)if(text.charCodeAt(i)===10)lines.push(i+1)
 const rows=[],stack=[]
 for(let i=0;i<tokens.length;i++){
   const t=tokens[i]
   if(t.type!=='heading_open'||t.level!==0||!t.map)continue
   const [ln]=t.map,depth=Number(t.tag.slice(1)),meta=t.meta?.noteHeading
   const label=meta?.label??tokens[i+1]?.content??''
   const prev=tokens[i-1],anchor=meta?.anchor
   if(meta?.anchorConflict||prev?.type==='note_stable_anchor'&&!anchor)return []
   const from=anchor&&prev?.content===anchor?lines[prev.map[0]]:lines[ln]
   // Closing chapters must stop before the next title's fixed anchor.
   while(stack.length&&stack.at(-1).depth>=depth)stack.pop().to=from
   const row={line:ln+1,from,to:text.length,depth,label,anchor,parent:stack.at(-1)?.line??null,index:rows.length}
   rows.push(row);stack.push(row)
 }
 return rows
}

export function siblingSections(rows,line){
 const subject=rows.find(r=>r.line===line)
 return subject?rows.filter(r=>r.depth===subject.depth&&r.parent===subject.parent):[]
}

export function planChapterMove(text,parse,fromLine,toLine,side,rows=chapterSections(text,parse)){
 if(!['before','after'].includes(side)||fromLine===toLine)return null
 const siblings=siblingSections(rows,fromLine)
 const origin=siblings.findIndex(r=>r.line===fromLine),target=siblings.findIndex(r=>r.line===toLine)
 if(origin<0||target<0)return null
 const left=Math.min(origin,target),right=Math.max(origin,target)
 const slice=siblings.slice(left,right+1)
 if(slice.some((r,i)=>i>0&&slice[i-1].to!==r.from))return null
 const destination=target+(side==='after'?1:0)-(origin<target?1:0)
 if(destination===origin)return null
 const order=siblings.slice()
 order.splice(destination,0,...order.splice(origin,1))
 const newRange=order.slice(left,right+1)
 const body=new Map()
 const ends=[]
 for(const r of slice){
   const bytes=text.slice(r.from,r.to)
   let last=bytes.length
   while(last>0&&bytes.charCodeAt(last-1)===10)last--
   ends.push(bytes.slice(last))
   body.set(r.line,bytes.slice(0,last))
 }
 const from=slice[0].from,to=slice.at(-1).to
 const insert=newRange.map((r,i)=>body.get(r.line)+ends[i]).join('')
 const output=text.slice(0,from)+insert+text.slice(to)
 if(output===text)return null
 const next=chapterSections(output,parse)
 const childrenOf=root=>{
   let end=root.index+1
   while(end<rows.length&&rows[end].from<root.to)end++
   return rows.slice(root.index,end)
 }
 const expected=[...rows.filter(r=>r.from<from),...newRange.flatMap(childrenOf),...rows.filter(r=>r.from>=to)]
 if(next.length!==expected.length||next.some((r,i)=>identity(r)!==identity(expected[i])))return null
 const changed=next[expected.findIndex(x=>x.line===fromLine)]
 return {from,to,insert,at:changed.from,range:slice,order:newRange}
}
