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
export function outlineLayout(headings){
  const parents=[]
  const levels=headings.map(({depth})=>{
    while(parents.length&&parents.at(-1)>=depth)parents.pop()
    parents.push(depth)
    return parents.length-1
  })
  return {compact:headings.length<=3,levels}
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
function literalPattern(query){
  return new RegExp(query.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&'),'giu')
}
export function findRanges(text,query,limit=5000){
  if(!query)return {ranges:[],capped:false}
  const re=literalPattern(query)
  const ranges=[]
  for(const m of text.matchAll(re)){
    if(ranges.length>=limit)return {ranges,capped:true}
    ranges.push({from:m.index,to:m.index+m[0].length})
  }
  return {ranges,capped:false}
}
export function retainFindTarget(ranges,capped,target){
  // Keep one slot for a verified project-search hit beyond the in-note
  // display limit. The list remains capped so replace-all stays disabled.
  if(capped&&ranges.length&&target.from>ranges.at(-1).from){
    ranges[ranges.length-1]=target
    return ranges.length-1
  }
  return ranges.findIndex(x=>x.from===target.from&&x.to===target.to)
}
export function sourceLineMatch(doc,query,line){
  if(!query||!Number.isSafeInteger(line)||line<1||line>doc.lines)return null
  const row=doc.line(line),hit=literalPattern(query).exec(row.text)
  if(!hit)return null
  const from=row.from+hit.index
  return {from,to:from+hit[0].length}
}

// Count matches in rendered inline text, not in URLs, Markdown delimiters or
// fenced code. A different count in ProseMirror makes the mapping ambiguous.
export function visualLineMatch(tokens,segments,query,line){
  if(!query||!Number.isSafeInteger(line)||line<1)return null
  const re=literalPattern(query)
  let wanted=-1,total=0
  for(const token of tokens){
    if(token.type!=='inline')continue
    let text=''
    for(const child of token.children??[]){
      if(child.type==='text'||child.type==='code_inline')text+=child.content
      else if(child.type==='softbreak'||child.type==='hardbreak')text+='\n'
      else if(!child.nesting)text+='\uFFFC'
    }
    for(const [offset,value] of text.split('\n').entries()){
      for(const _ of value.matchAll(re)){
        if(wanted<0&&token.map?.[0]===line-1-offset)wanted=total
        total++
      }
    }
  }
  if(wanted<0)return null
  let count=0,target=null
  for(const {value,pos,code} of segments){
    if(code)continue
    for(const hit of value.matchAll(re)){
      if(count===wanted){
        const from=pos+hit.index
        target={from,to:from+hit[0].length}
      }
      count++
    }
  }
  return count===total?target:null
}
export class OpenSequence{
  current=null
  begin(project,rel){return this.current={project,rel}}
  clear(){this.current=null}
  isCurrent(r){return this.current===r}
}
export function restoreTarget(mark,version,headings){
  const view=views.has(mark?.view)?mark.view:'visual'
  if(mark?.version===version&&Number.isSafeInteger(mark.index)&&mark.index>=startOf(view)){
    const target={view,index:mark.index}
    if(mark.offset)target.offset=mark.offset
    else if(mark.gap)target.gap=mark.gap
    return target
  }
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
  else if(Number.isFinite(mark.gap)&&mark.gap>0)r.gap=Math.min(128,mark.gap)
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
