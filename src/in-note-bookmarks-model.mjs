const width=48
const storeKey='inspiration-notes:in-note-bookmarks:v1'
const uniqueIndex=(text,quote)=>{
  if(!quote)return null
  const at=text.indexOf(quote)
  return at>=0&&text.indexOf(quote,at+1)<0?at:null
}
function fingerprint(text){
  let a=2166136261,b=0
  for(let i=0;i<text.length;i++){
    const c=text.charCodeAt(i)
    a=Math.imul(a^c,16777619)
    b=Math.imul(b,31)+c|0
  }
  return [text.length,a,b].join(':')
}
export function bookmarkAnchor(text,at){
  if(!Number.isInteger(at)||at<0||at>text.length)return null
  const before=text.slice(Math.max(0,at-width),at),after=text.slice(at,at+width)
  const quote=before+after
  return {at,before,after,stamp:fingerprint(text),unique:Boolean(quote.trim())&&uniqueIndex(text,quote)!==null}
}
export function resolveBookmark(anchor,text){
  if(!anchor||typeof anchor.before!=='string'||typeof anchor.after!=='string')return null
  const quote=anchor.before+anchor.after
  if(Number.isInteger(anchor.at)&&anchor.at>=0&&anchor.at<=text.length&&
    text.slice(anchor.at-anchor.before.length,anchor.at+anchor.after.length)===quote&&anchor.stamp===fingerprint(text))return anchor.at
  if(!anchor.unique)return null
  const first=uniqueIndex(text,quote)
  return first===null?null:first+anchor.before.length
}

export function createBookmarkStore(storage){
  // An array avoids collisions even for project IDs and filenames such as "__proto__".
  function read(){
    try{
      const data=JSON.parse(storage.getItem(storeKey)??'[]')
      return Array.isArray(data)?data.filter(row=>row&&typeof row.project==='string'&&typeof row.file==='string'&&
        Array.isArray(row.marks)): []
    }catch{return []}
  }
  function update(rows){storage.setItem(storeKey,JSON.stringify(rows))}
  return {
    list(project,file){return read().find(row=>row.project===project&&row.file===file)?.marks??[]},
    add(project,file,name,kind,anchor,raw){
      const rows=read()
      let row=rows.find(row=>row.project===project&&row.file===file)
      if(!row){row={project,file,marks:[]};rows.push(row)}
      if(row.marks.length>=100)throw new Error('这篇笔记最多保留 100 个书签。')
      const id=globalThis.crypto.randomUUID()
      const mark={id,name,kind,anchor,raw}
      row.marks.push(mark)
      update(rows)
      return mark
    },
    remove(project,file,id){
      const rows=read(),row=rows.find(row=>row.project===project&&row.file===file)
      if(!row)return
      row.marks=row.marks.filter(mark=>mark.id!==id)
      update(rows.filter(row=>row.marks.length))
    },
    remap(project,old,next){
      const rows=read()
      const affected=rows.filter(row=>row.project===project&&(row.file===old||row.file.startsWith(old+'/')))
      if(!affected.length)return
      const rest=rows.filter(row=>!affected.includes(row))
      if(typeof next==='string'){
        for(const row of affected){
          const file=next+row.file.slice(old.length)
          rest.push({...row,file})
        }
      }
      update(rest)
    }
  }
}

// Text and positions are aligned by UTF-16 length, including opaque inline nodes.
export function visualTextMap(doc){
  const blocks=[],parts=[]
  let offset=0
  doc.descendants((node,pos)=>{
    if(!node.isTextblock)return
    let text='',plain=node.type?.name==='paragraph'||!node.type
    node.forEach(child=>{
      if(child.isText){
        text+=child.text
        if(child.marks?.length)plain=false
      }else{
        text+='\uFFFC'.repeat(child.nodeSize)
        plain=false
      }
    })
    blocks.push({text,plain,from:pos+1,to:pos+1+node.content.size,offset})
    parts.push(text);offset+=text.length+1
    return false
  })
  return {text:parts.join('\n'),blocks}
}
function plainBlockOffset(raw,block){
  const {text}=block
  if(!block.plain||!text.trim()||text.includes('\n'))return null
  const at=uniqueIndex(raw,text)
  if(at===null||at>0&&raw[at-1]!=='\n'||at+text.length<raw.length&&raw[at+text.length]!=='\n')return null
  // A literal could instead be an HTML/code block line. Those documents fall back to native-mode jumps.
  if(/[<`~]/.test(raw)||/^ {0,3}(?:-{3,}|={3,})\s*$/m.test(raw))return null
  return at
}
export function rawOffsetForBlock(raw,block,pos){
  if(!block||pos<block.from||pos>block.to)return null
  const at=plainBlockOffset(raw,block)
  return at===null?null:at+pos-block.from
}
export function visualPositionForRaw(raw,at,map){
  // Walk only plausible target blocks; do not scan the whole raw document for every paragraph.
  const lo=at===0?0:raw.lastIndexOf('\n',at-1)+1
  const eol=raw.indexOf('\n',at),hi=eol<0?raw.length:eol
  const literal=raw.slice(lo,hi)
  const hits=map.blocks.filter(block=>block.plain&&block.text===literal)
  if(hits.length!==1||plainBlockOffset(raw,hits[0])!==lo)return null
  return hits[0].from+at-lo
}
