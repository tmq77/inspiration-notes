import MarkdownIt from 'markdown-it'
const parser=new MarkdownIt()
const cached=new WeakMap()
function split(line){
  if(line.length>12000)return null
  const prefix=/^ {0,3}/.exec(line)[0],start=prefix.length,end=line.trimEnd().length
  const leading=line[start]==='|',trailing=line[end-1]==='|'&&line[end-2]!=='\\'
  const first=start+Number(leading)
  const cells=[]
  let previous=first
  for(let i=first;i<end;i++){
    if(line[i]==='|'&&line[i-1]!=='\\'){cells.push({text:line.slice(previous,i),end:i});previous=i+1}
  }
  if(!trailing)cells.push({text:line.slice(previous,end),end})
  if(!cells.length||cells.length>48)return null
  return {prefix,tail:line.slice(end),cells,canonical:leading&&trailing}
}
function tableScopes(doc){
  if(!cached.has(doc)){
    const tokens=parser.parse(doc.toString(),{}),scopes=[]
    let table=null
    for(const token of tokens){
      if(token.type==='table_open'&&token.level===0){
        table={range:token.map,rows:[]};scopes.push(table)
      }else if(table){
        if(token.type==='table_close')table=null
        else if(token.type==='tr_open')table.rows.push([])
        else if(token.type==='inline')table.rows.at(-1)?.push(token.children??[])
      }
    }
    cached.set(doc,scopes)
  }
  return cached.get(doc)
}
export function sourceTableContext(state){
  const {doc,selection}=state
  if(doc.length>240000||selection.ranges.length!==1)return null
  const line=doc.lineAt(selection.main.head)
  if(!line.text.includes('|')||doc.lineAt(selection.main.from).number!==doc.lineAt(selection.main.to).number)return null
  const scope=tableScopes(doc).find(({range:[a,b]})=>a<line.number&&line.number<=b)
  if(!scope||scope.range[1]-scope.range[0]>300)return null
  const [first,last]=scope.range,rows=[]
  let width=0
  for(let i=first+1;i<=last;i++){
    const row=split(doc.line(i).text)
    // A valid GFM table may silently discard extra cells or absorb following
    // prose until a blank line. Never normalize such an ambiguous range.
    if(!row||width&&row.cells.length!==width||width===1&&!row.canonical)return null
    width=row.cells.length
    rows.push(row)
  }
  const row=line.number-first-1
  const found=rows[row].cells.findIndex(c=>c.end>=selection.main.head-line.from)
  const column=found<0?width-1:found
  return {from:doc.line(first+1).from,to:doc.line(last).to,rows,width,row,column,parsedRows:scope.rows,
    rowDelete:row>1&&rows.length>3,columnDelete:width>1,
    columnMoveLeft:column>0,columnMoveRight:column<width-1,
    transpose:width>1&&rows.length>2&&rows.length-1<=48,
    chart:width>1&&rows.length>2}
}
function cellDisplay(tokens){
  return tokens.map(token=>{
    if(token.type==='softbreak'||token.type==='hardbreak')return ' '
    if(token.type==='image')return token.children?.length?cellDisplay(token.children):token.content
    if(['text','code_inline','text_special'].includes(token.type))return token.content
    return ''
  }).join('').trim()
}
export function sourceTableValues(ctx){
  if(!ctx?.chart)return null
  const [headers,...rows]=ctx.parsedRows.map(row=>row.map(cellDisplay))
  return {headers,rows}
}
export function sourceTableAction(ctx,action){
  if(!ctx)return null
  const {from,to,rows,width,column,row}=ctx
  const body=rows.map(r=>({...r,cells:r.cells.map(c=>r.canonical?c.text:' '+c.text.trim()+' ')}))
  let active=row,destination=0
  if(action==='row-add'){
    active=Math.max(2,row+1)
    destination=column
    if(body.length>=300)return null
    body.splice(active,0,{prefix:rows[0].prefix,tail:'',cells:Array(width).fill('   ')})
  }else if(action==='row-delete'){
    if(!ctx.rowDelete)return null
    body.splice(row,1);active=Math.min(active,body.length-1)
  }else if(action==='column-add'){
    if(width>=48)return null
    if(row===1)active=0
    destination=column+1
    body.forEach((r,i)=>r.cells.splice(column+1,0,i===1?' --- ':'   '))
  }else if(action==='column-delete'){
    if(!ctx.columnDelete)return null
    for(const r of body)r.cells.splice(column,1)
  }else if(action==='column-move-left'||action==='column-move-right'){
    destination=column+(action==='column-move-left'?-1:1)
    if(destination<0||destination>=width)return null
    for(const {cells} of body)[cells[column],cells[destination]]=[cells[destination],cells[column]]
  }else if(action==='transpose'){
    if(!ctx.transpose)return null
    const rowTemplate={prefix:rows[0].prefix,tail:''}
    const values=[body[0],...body.slice(2)]
    const next=Array.from({length:width},(_,i)=>({...rowTemplate,cells:values.map(r=>r.cells[i])}))
    next.splice(1,0,{...rowTemplate,cells:values.map(()=> ' --- ')})
    body.splice(0,body.length,...next)
    active=column===0?0:column+1
    destination=Math.max(0,row-1)
  }else if(['left','center','right'].includes(action)){
    const current=body[1].cells[column]
    const match=/^(\s*):?(-+):?(\s*)$/.exec(current)
    if(!match)return null
    const change=match[1]+(action==='center'||action==='left'?':':'')+match[2]+(action==='center'||action==='right'?':':'')+match[3]
    if(change===current)return null
    body[1].cells[column]=change
  }else return null
  const lines=body.map(r=>r.prefix+'|'+r.cells.join('|')+'|'+r.tail)
  const anchor=from+lines.slice(0,active).reduce((sum,l)=>sum+l.length+1,0)+body[active].prefix.length+1+
    body[active].cells.slice(0,destination).reduce((sum,c)=>sum+c.length+1,0)
  return {from,to,insert:lines.join('\n'),anchor:action==='column-add'||action==='row-add'?anchor+1:anchor}
}
