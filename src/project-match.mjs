export const resultLimit=80

// Use the same literal, Unicode-aware matching as the in-note find bar.
// Keep offsets in the original UTF-16 string, including mixed case and emoji.
export function literalMatch(query){
  return new RegExp(query.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&'),'iu')
}

export function firstMatch(pattern,rel,text){
  const hit=pattern.exec(text)
  if(!hit)return null
  const start=hit.index,end=start+hit[0].length
  let line=1,lastBreak=-1
  for(let i=text.indexOf('\n');i>=0&&i<start;i=text.indexOf('\n',i+1)){
    line++;lastBreak=i
  }
  const nextBreak=text.indexOf('\n',end),stop=nextBreak<0?text.length:nextBreak
  let left=Math.max(lastBreak+1,start-42),right=Math.min(stop,end+68)
  if(left>0&&/[\uDC00-\uDFFF]/.test(text[left]))left--
  if(right<text.length&&/[\uD800-\uDBFF]/.test(text[right-1]))right++
  const prefix=left>lastBreak+1?'…':''
  const snippet=prefix+text.slice(left,right)+(right<stop?'…':'')
  return {rel,line,snippet,from:prefix.length+start-left,to:prefix.length+end-left}
}

// The main process excludes these paths, so an unsaved deletion cannot leave
// a stale hit. No draft text crosses IPC for a project search.
export function mergeDraftResults(disk,drafts,query){
  if(!drafts.length)return disk
  const pattern=literalMatch(query),items=[]
  let total=disk.total
  for(const {rel,draft} of drafts){
    const hit=firstMatch(pattern,rel,draft.text)
    if(!hit)continue
    total++
    if(items.length<resultLimit)items.push({...hit,draft:true})
  }
  return {...disk,total,scanned:disk.scanned+drafts.length,items:items.concat(disk.items).slice(0,resultLimit)}
}
