import MarkdownIt from 'markdown-it'
const parser=new MarkdownIt()
const cached=new WeakMap()
function split(line){
  if(line.length>12000)return null
  const start=/^ {0,3}\|/.exec(line)
  if(!start)return null
  const first=start[0].length-1
  const rest=[]
  let previous=first
  for(let i=first+1;i<line.length;i++){
    if(line[i]==='|'&&line[i-1]!=='\\'){rest.push({text:line.slice(previous+1,i),end:i});previous=i}
  }
  if(!rest.length||rest.length>48||line.slice(previous+1).trim())return null
  return {prefix:line.slice(0,first),tail:line.slice(previous+1),cells:rest}
}
export function sourceTableContext(state){
  const {doc,selection}=state
  if(doc.length>240000||selection.ranges.length!==1)return null
  const line=doc.lineAt(selection.main.head)
  if(!line.text.trimStart().startsWith('|')||doc.lineAt(selection.main.from).number!==doc.lineAt(selection.main.to).number)return null
  if(!cached.has(doc))cached.set(doc,parser.parse(doc.toString(),{}).filter(t=>t.type==='table_open'&&t.level===0).map(t=>t.map))
  const scope=cached.get(doc).find(([a,b])=>a<line.number&&line.number<=b)
  if(!scope||scope[1]-scope[0]>300)return null
  const [first,last]=scope,rows=[]
  let width=0
  for(let i=first+1;i<=last;i++){
    const row=split(doc.line(i).text)
    if(!row||width&&row.cells.length!==width)return null
    width=row.cells.length
    rows.push(row)
  }
  const row=line.number-first-1
  const found=rows[row].cells.findIndex(c=>c.end>=selection.main.head-line.from)
  return {from:doc.line(first+1).from,to:doc.line(last).to,rows,width,row,column:found<0?width-1:found,
    rowDelete:row>1&&rows.length>3,columnDelete:width>1}
}
export function sourceTableAction(ctx,action){
  if(!ctx)return null
  const {from,to,rows, width,column, row}=ctx
  const body=rows.map(r=>({...r,cells:r.cells.map(c=>c.text)}))
  let active=row
  if(action==='row-add'){
    active=Math.max(2,row+1)
    if(body.length>=300)return null
    body.splice(active,0,{prefix:rows[0].prefix,tail:'',cells:Array(width).fill('   ')})
  }else if(action==='row-delete'){
    if(!ctx.rowDelete)return null
    body.splice(row,1);active=Math.min(active,body.length-1)
  }else if(action==='column-add'){
    if(width>=48)return null
    body.forEach((r,i)=>r.cells.splice(column+1,0,i===1?' --- ':'   '))
  }else if(action==='column-delete'){
    if(!ctx.columnDelete)return null
    for(const r of body)r.cells.splice(column,1)
  }else if(['left','center','right'].includes(action)){
    const current=body[1].cells[column]
    const match=/^(\s*):?(-+):?(\s*)$/.exec(current)
    if(!match)return null
    const change=match[1]+(action==='center'||action==='left'?':':'')+match[2]+(action==='center'||action==='right'?':':'')+match[3]
    if(change===current)return null
    body[1].cells[column]=change
  }else return null
  const lines=body.map(r=>r.prefix+'|'+r.cells.join('|')+'|'+r.tail)
  const anchor=from+lines.slice(0,active).reduce((sum,l)=>sum+l.length+1,0)+body[active].prefix.length+1
  return {from,to,insert:lines.join('\n'),anchor}
}
