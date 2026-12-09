export const formatActions=[
  ['bold','加粗','Ctrl+B'],['italic','斜体','Ctrl+I'],
  ['h1','一级标题','Ctrl+1'],['h2','二级标题','Ctrl+2'],['h3','三级标题','Ctrl+3'],
  ['h4','四级标题','Ctrl+4'],['h5','五级标题','Ctrl+5'],['h6','六级标题','Ctrl+6'],['h0','正文','Ctrl+0'],
  ['link','链接','Ctrl+K'],['code','代码块','Ctrl+Shift+K'],['quote','引用','Ctrl+Shift+Q'],
  ['ordered','有序列表','Ctrl+Shift+['],['bullet','无序列表','Ctrl+Shift+]'],
  ['task','任务清单','Ctrl+Shift+X'],['table','插入表格','Ctrl+T']
]
const plain={b:'bold',i:'italic',k:'link',t:'table',s:'save',n:'new',z:'undo',y:'redo','/':'mode'}
const shifted={k:'code',m:'formula-block',q:'quote',x:'task',z:'redo'}
export function keyboardCommand(e){
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.keyCode===229)return null
  const key=e.key.toLowerCase()
  if(key==='enter')return e.shiftKey?'para-before':'para-after'
  if(!e.shiftKey&&(key==='='||e.code==='Equal'))return 'heading-up'
  if(!e.shiftKey&&(key==='-'||e.code==='Minus'))return 'heading-down'
  if(e.shiftKey){
    if(e.code==='BracketLeft'||key==='{')return 'ordered'
    if(e.code==='BracketRight'||key==='}')return 'bullet'
    return shifted[key]||null
  }
  if(/^[0-6]$/.test(key))return 'h'+key
  return plain[e.code==='Slash'?'/':key]||null
}
function range(from,to,insert,anchor=from+insert.length,head=anchor){return {from,to,insert,anchor,head}}
function lineRange(text,from,to){
  const start=from===0?0:text.lastIndexOf('\n',from-1)+1
  const selectedEnd=to>from&&text[to-1]==='\n'?to-1:to
  const next=text.indexOf('\n',selectedEnd)
  return {start,end:next===-1?text.length:next}
}
const heading=/^([ \t]{0,3})(?:#{1,6}(?:[ \t]+|$))/
const markers={quote:/^>[ \t]?/,ordered:/^\d+[.)][ \t]+/,bullet:/^[-+*][ \t]+(?!\[[ xX]\](?:[ \t]|$))/,task:/^[-+*][ \t]+\[[ xX]\](?:[ \t]+|$)/}
const anyList=/^(?:(?:[-+*][ \t]+(?:\[[ xX]\](?:[ \t]+|$))?)|\d+[.)][ \t]+)/
export function editSource(command,text,from,to,{codeLanguage=''}={}) {
  if(command==='bold'||command==='italic'){
    const mark=command==='bold'?'**':'*'
    const part=text.slice(from,to)
    if(from!==to&&part.trim().includes('\n'))return null
    const marked=n=>command==='bold'?n>=2:n%2===1
    const left=part.match(/^\*+/)?.[0].length||0,right=part.match(/\*+$/)?.[0].length||0
    if(part.length>left+right&&marked(left)&&marked(right))
      return range(from,to,part.slice(mark.length,-mark.length),from,to-2*mark.length)
    const before=text.slice(0,from).match(/\*+$/)?.[0].length||0
    const after=text.slice(to).match(/^\*+/)?.[0].length||0
    if(marked(before)&&marked(after))
      return range(from-mark.length,to+mark.length,part,from-mark.length,to-mark.length)
    const prefix=part.match(/^\s*/)[0],suffix=part.trim()?part.match(/\s*$/)[0]:''
    const middle=part.slice(prefix.length,part.length-suffix.length)
    const at=from+prefix.length+mark.length
    return range(from,to,prefix+mark+middle+mark+suffix,at,at+middle.length)
  }
  const {start,end}=lineRange(text,from,to)
  const old=text.slice(start,end)
  if(command==='code'){
    const ticks=String.fromCharCode(96)
    const max=[...old.matchAll(/[\x60]+/g)].reduce((n,m)=>Math.max(n,m[0].length),2)
    const fence=ticks.repeat(max+1)
    return range(start,end,fence+codeLanguage+'\n'+old+'\n'+fence,start+fence.length+codeLanguage.length+1+(from-start),start+fence.length+codeLanguage.length+1+(to-start))
  }
  const lines=old.split('\n')
  let result,delta=0
  if(/^h[0-6]$/.test(command)){
    const level=Number(command[1])
    result=lines.map((line,i)=>{
      if(!line.trim()&&lines.length>1)return line
      const found=heading.exec(line)
      const indent=found?.[1]||''
      const prefix=indent+(level?'#'.repeat(level)+' ':'')
      if(!i)delta=prefix.length-(found?.[0]?.length||0)
      return prefix+line.slice(found?.[0]?.length||0)
    }).join('\n')
  }else if(markers[command]){
    const clean=lines.map(line=>line.replace(/^[ \t]*/,''))
    const toggle=clean.filter(Boolean).length>0&&clean.filter(Boolean).every(line=>markers[command].test(line))
    let n=0
    result=lines.map((line,i)=>{
      if(!line.trim()&&lines.length>1)return line
      const leading=line.match(/^[ \t]*/)[0]
      const plain=clean[i]
      const strip=command==='quote'?markers.quote:anyList
      const prefix=toggle?'':{quote:'> ',ordered:(++n)+'. ',bullet:'- ',task:'- [ ] '}[command]
      if(!i)delta=prefix.length-(plain.match(strip)?.[0].length||0)
      return leading+prefix+plain.replace(strip,'')
    }).join('\n')
  }else return null
  if(result===old)return null
  if(from===to){const pos=Math.max(start,Math.min(start+result.length,from+delta));return range(start,end,result,pos)}
  return range(start,end,result,start,start+result.length)
}
export function tableMarkdown(rows,columns){
  if(!Number.isInteger(rows)||!Number.isInteger(columns)||rows<2||rows>25||columns<1||columns>12)
    throw new Error('表格须为 2～25 行（含表头）、1～12 列。')
  const row=(value)=>'| '+Array(columns).fill(value).join(' | ')+' |'
  return [row(''),row('---'),...Array(rows-1).fill(row(''))].join('\n')
}
export function sourceBlock(text,at,block){
  const {end}=lineRange(text,at,at)
  const previous=text.slice(0,end)
  const before=previous.trim()&&!previous.endsWith('\n\n')?'\n\n':''
  const after=end===text.length?'':text[end+1]==='\n'?'':'\n'
  return range(end,end,before+block+after,end+before.length+2)
}
export function sourceLink(text,from,to){
  const {start,end}=lineRange(text,from,to)
  const line=text.slice(start,end)
  for(const m of line.matchAll(/(?<![!\\])\[([^\[\]\n]*(?:\\[\[\]][^\[\]\n]*)*)\]\(([^()\s]+)\)/g)){
    const a=start+m.index,b=a+m[0].length
    if(from>=a&&to<=b)return {from:a,to:b,label:m[1].replace(/\\([\[\]\\])/g,'$1'),href:m[2]}
  }
  return {from,to,label:text.slice(from,to).replace(/\n+/g,' '),href:''}
}
export function cleanHref(value){
  value=value.trim()
  if(!value||value.length>2048||/[\u0000-\u001f\u007f\\]/.test(value)||
    /^(?:\/\/|[a-z][a-z\d+.-]*:)/i.test(value)&&!/^(https?:\/\/|mailto:)/i.test(value))
    throw new Error('请输入有效地址，例如 https://example.com 或 ./笔记.md。')
  if(/^https?:/i.test(value)){try{new URL(value)}catch{throw new Error('网页地址无效。')}}
  return value.replace(/[\s<>()"]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'))
}
export function linkText(label,href){return '['+label.replace(/[[\]\\]/g,'\\$&')+']('+href+')'}
