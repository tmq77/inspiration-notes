const listLine=/^( *)([-+*]|\d{1,9}[.)])([ \t]+)/
const task=/^([ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+)\[([ xX])\](?=[ \t]|$)/
const edit=(from,to,insert,anchor=from+insert.length,head=anchor)=>({from,to,insert,anchor,head})
function lineAt(text,at){
  const from=at===0?0:text.lastIndexOf('\n',at-1)+1
  const end=text.indexOf('\n',at)
  return {from,to:end<0?text.length:end}
}
function listRow(line){const m=listLine.exec(line);return m?{indent:m[1].length,width:m[2].length+m[3].length}:null}
function fences(text){
  const items=[]
  let from=0,open=null
  while(from<=text.length){
    const end=text.indexOf('\n',from),to=end<0?text.length:end
    const value=text.slice(from,to)
    const m=/^( {0,3})(`{3,}|~{3,})(.*)$/.exec(value)
    if(m){
      if(open){
        if(m[2][0]===open.fence[0]&&m[2].length>=open.fence.length&&m[3].trim()===''){
          items.push({...open,to,body:text.slice(open.bodyAt,Math.max(open.bodyAt,from-1))})
          open=null
        }
      }else if(m[2][0]!=='`'||!m[3].includes('`')){
        open={from,to,bodyAt:Math.min(to+1,text.length),fence:m[2],prefix:m[1]+m[2],language:m[3].trim().split(/\s/)[0],headTo:to,info:m[3]}
      }
    }
    if(end<0)break
    from=to+1
  }
  if(open)items.push({...open,to:text.length,body:text.slice(open.bodyAt)})
  return items
}
export function sourceCodeAt(text,position){
  const found=fences(text).find(f=>f.from<=position&&position<=f.to)
  if(!found||/^(?:plot|latex)$/i.test(found.language))return null
  return found
}
export function sourceParagraph(id,text,from,to){
  if(!['heading-up','heading-down','para-before','para-after','list-indent','list-outdent','task-done','task-todo','task-toggle'].includes(id))return null
  const start=lineAt(text,from),end=lineAt(text,to>from&&text[to-1]==='\n'?to-1:to)
  if(id.startsWith('list-')&&!listRow(text.slice(start.from,start.to)))return null
  const active=fences(text).find(f=>f.from<=from&&from<=f.to)
  if(active&&!['para-before','para-after'].includes(id))return null
  const selected=text.slice(start.from,end.to).split('\n')
  if(id==='heading-up'||id==='heading-down'){
    let delta=0
    const lines=selected.map((line,i)=>line.replace(/^( {0,3})(#{1,6})(?=\s|$)/,(_m,space,prefix)=>{
      const n=Math.max(1,Math.min(6,prefix.length+(id==='heading-up'?-1:1)))
      if(!i)delta=n-prefix.length
      return space+'#'.repeat(n)
    })).join('\n')
    return lines===selected.join('\n')?null:edit(start.from,end.to,lines,Math.max(start.from,from+delta),to===from?Math.max(start.from,from+delta):start.from+lines.length)
  }
  if(id==='para-before'||id==='para-after'){
    let lo=active?.from??start.from,hi=active?.to??end.to
    if(!active){
      while(lo>0){
        const previous=lineAt(text,lo-1),value=text.slice(previous.from,previous.to)
        if(!value.trim()||/^(?: {0,3}#{1,6}\s| {0,3}>s?|\s*[-+*]\s)/.test(value))break
        lo=previous.from
      }
      while(hi<text.length){
        const next=lineAt(text,hi+1),value=text.slice(next.from,next.to)
        if(!value.trim()||/^(?: {0,3}#{1,6}\s| {0,3}>\s?|\s*[-+*]\s)/.test(value))break
        hi=next.to
      }
    }
    const pos=id==='para-before'?lo:hi
    return edit(pos,pos,'\n\n',id==='para-before'?pos:pos+2)
  }
  if(id.startsWith('task-')){
    const seen=selected.map(line=>task.exec(line)).filter(Boolean)
    if(!seen.length)return null
    const done=id==='task-done'||id==='task-toggle'&&!seen.every(m=>m[2].toLowerCase()==='x')
    const lines=selected.map(line=>line.replace(task,(_m,lead)=>lead+(done?'[x]':'[ ]'))).join('\n')
    return lines===selected.join('\n')?null:edit(start.from,end.to,lines,from,to)
  }
  if(id==='list-indent'||id==='list-outdent'){
    const row=listRow(selected[0])
    if(!row)return null
    let lo=start.from,parent=null
    while(lo>0){
      const prev=lineAt(text,lo-1),value=text.slice(prev.from,prev.to),p=listRow(value)
      if(!value.trim())break
      if(p&&(id==='list-indent'?p.indent<=row.indent:p.indent<row.indent)){parent=p;break}
      if(!p&&value.search(/\S/)<row.indent)break
      lo=prev.from
    }
    if(id==='list-indent'&&(!parent||parent.indent!==row.indent)||id==='list-outdent'&&!row.indent)return null
    const count=id==='list-indent'?Math.min(10,parent.width):Math.min(row.indent,parent?row.indent-parent.indent:2)
    if(selected.some(line=>line.trim()&&line.search(/\S/)<row.indent))return null
    let hi=end.to
    while(hi<text.length){
      const next=lineAt(text,hi+1),value=text.slice(next.from,next.to)
      if(!value.trim()||value.search(/\S/)<=row.indent)break
      selected.push(value);hi=next.to
    }
    const lines=selected.map(line=>!line.trim()?line:id==='list-indent'?' '.repeat(count)+line:line.slice(count)).join('\n')
    const shift=id==='list-indent'?count:-count
    return edit(start.from,hi,lines,Math.max(start.from,from+shift),to===from?Math.max(start.from,from+shift):start.from+lines.length)
  }
  return null
}
export function sourceStructure(id,text,from,to){
  if(id==='front-matter'){
    if(/^(?:---|\+\+\+)[ \t]*\n/.test(text)&&/\n(?:---|\.\.\.|\+\+\+)[ \t]*(?:\n|$)/.test(text))return null
    const insert='---\ntitle: 笔记标题\n---\n\n'
    return edit(0,0,insert,11,15)
  }
  if(id==='footnote'||id==='reference-link'){
    if(fences(text).some(f=>f.from<=from&&from<=f.to))return null
    const prefix=id==='footnote'?'note':'link'
    let n=1
    while(new RegExp('(?:\\[\\^?|\\]\\[)'+prefix+'-'+n+'\\]','i').test(text))n++
    const key=prefix+'-'+n
    const selected=text.slice(from,to)
    if(id==='reference-link'&&selected.includes('\n'))return null
    const label=selected.replace(/[[\]\\]/g,'\\$&')||'链接文字'
    const mark=id==='footnote'?'[^'+key+']':'['+label+']['+key+']'
    const at=id==='footnote'?to:from
    const definition='\n\n'+(id==='footnote'?'[^'+key+']: 在这里补充脚注。':'['+key+']: https://example.com')+'\n'
    if(to===text.length)return edit(at,to,mark+definition,at+mark.length)
    return {changes:[{from:at,to,insert:mark},{from:text.length,to:text.length,insert:definition}],anchor:at+mark.length,head:at+mark.length}
  }
  return null
}

export function sourceCodeIndent(text,from,to,size,outdent){
  if(to<from||from<0||to>text.length)return null
  const block=sourceCodeAt(text,from)
  if(!block||from<block.bodyAt)return null
  const start=lineAt(text,from),end=lineAt(text,to>from&&text[to-1]==='\n'?to-1:to)
  if(end.to>block.bodyAt+block.body.length)return null
  const width=[2,4,8].includes(size)?size:2
  const original=text.slice(start.from,end.to),lines=original.split('\n')
  const counts=lines.map(line=>outdent?(line.startsWith('\t')?1:Math.min(width,line.match(/^ */)[0].length)):width)
  const insert=lines.map((line,i)=>outdent?line.slice(counts[i]):' '.repeat(width)+line).join('\n')
  if(original===insert)return null
  const anchor=Math.max(start.from,from+(outdent?-counts[0]:width))
  return edit(start.from,end.to,insert,anchor,from===to?anchor:start.from+insert.length)
}
