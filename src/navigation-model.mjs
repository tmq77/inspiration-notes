const views=new Set(['visual','source','preview'])
const startOf=view=>view==='source'?1:0
function fingerprint(value){
  let hash=14695981039346656037n
  for(const ch of value)hash=BigInt.asUintN(64,(hash^BigInt(ch.codePointAt(0)))*1099511628211n)
  return hash.toString(16)
}
function titleLabel(inline){
  return (inline?.children||[]).map(t=>{
    if(t.type==='text'||t.type==='code_inline')return t.content
    if(t.type==='image')return t.content
    if(t.type==='softbreak'||t.type==='hardbreak')return ' '
    return ''
  }).join('').trim().replace(/\s+/g,' ')||'未命名标题'
}
export function outlineOf(tokens){
  const headings=[],stack=[]
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i]
    if(t.type!=='heading_open'||!t.map)continue
    const depth=Number(t.tag.slice(1)),label=titleLabel(tokens[i+1])
    while(stack.length&&stack.at(-1)[0]>=depth)stack.pop()
    stack.push([depth,label.normalize('NFC')])
    headings.push({index:headings.length,depth,label,line:t.map[0]+1,section:fingerprint(JSON.stringify(stack))})
  }
  return headings
}
export function findRanges(text,query,limit=5000){
  if(!query)return {ranges:[],capped:false}
  const re=new RegExp(query.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&'),'giu')
  const ranges=[]
  for(const m of text.matchAll(re)){
    if(ranges.length>=limit)return {ranges,capped:true}
    ranges.push({from:m.index,to:m.index+m[0].length})
  }
  return {ranges,capped:false}
}
export class OpenSequence{
  current=null
  begin(project,rel){return this.current={project,rel}}
  clear(){this.current=null}
  isCurrent(r){return this.current===r}
}
export function restoreTarget(mark,version,headings){
  const view=views.has(mark?.view)?mark.view:'visual'
  if(mark?.version===version&&Number.isSafeInteger(mark.index)&&mark.index>=startOf(view))
    return {view,index:mark.index,...(mark.offset?{offset:mark.offset}:{})}
  const same=mark?.section?headings.filter(h=>h.section===mark.section):[]
  return same.length===1?{heading:same[0].index,view}:{view,index:startOf(view)}
}
const STORAGE='inspiration.reading.v1'
function clean(mark){
  if(!mark||typeof mark.rel!=='string'||!mark.rel||typeof mark.version!=='string'||!views.has(mark.view)||
     !Number.isSafeInteger(mark.index)||mark.index<startOf(mark.view))return null
  const r={rel:mark.rel,version:mark.version,view:mark.view,index:mark.index}
  if(typeof mark.section==='string'&&/^[a-f0-9]{1,16}$/i.test(mark.section))r.section=mark.section
  if(Number.isFinite(mark.offset)&&mark.offset>0)r.offset=Math.min(1,mark.offset)
  return r
}
export class ReadingStore{
  constructor(storage){
    this.storage=storage
    this.items=new Map()
    try{
      for(const [id,value] of Object.entries(JSON.parse(storage?.getItem(STORAGE)||'{}'))){
        const mark=clean(value);if(mark)this.items.set(id,mark)
      }
    }catch{}
  }
  get(id){return this.items.get(id)||null}
  set(id,mark){
    const value=clean(mark)
    if(value)this.items.set(id,value)
    else this.items.delete(id)
    try{this.storage?.setItem(STORAGE,JSON.stringify(Object.fromEntries(this.items)))}catch{}
  }
  remap(id,from,to){
    const m=this.get(id)
    if(m&&(m.rel===from||m.rel.startsWith(from+'/')))this.set(id,{...m,rel:to+m.rel.slice(from.length)})
  }
}
