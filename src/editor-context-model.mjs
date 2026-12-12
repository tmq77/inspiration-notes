const row=(id,label,key,glyph='format')=>({id,label,key,glyph})
export function editorContextRows({selected=false,code=false,table=null,format=false,link=false,highlight=false,richCopy=false}={}){
  const edit=[...(selected?[row('cut','剪切','X','pen'),row('copy','复制','C','stack'),...(!code&&format&&richCopy?[row('rich-copy','复制带格式的内容',null,'stack')]:[])]:[]),row('paste','粘贴（纯文本）','V','file')]
  const groups=[{label:'剪贴板',items:edit}]
  if(code){
    groups.push({label:'代码块',items:[row('code-copy','复制代码',null,'code'),row('code-language','更改代码语言…',null,'code'),row('code-lines','高亮代码行…',null,'pen')]})
  }else{
    const items=[]
    if(selected&&format)items.push(row('bold','加粗','B'))
    if(selected&&highlight)items.push(row('highlight','高亮',null,'pen'))
    if(link)items.push(row('link','插入／编辑链接…','K','link'))
    if(items.length)groups.push({label:'格式',items})
    if(format&&!table){
      groups.push({label:'插入',items:[
        row('table','插入表格…','T','preview'),row('embed-note','引用另一篇正文…',null,'link'),
        row('note-stamp','插入手账印章…',null,'spark'),row('formula-builder','公式手写板…',null,'format')
      ]})
      if(selected)groups.push({label:'整理内容',items:[
        row('extract-note','拆成新笔记…',null,'file-plus'),row('append-note','追加到笔记…',null,'file-plus')
      ]})
    }
    if(table){
      const rows=[row('table/row-add','在下方插入表格行'),row('table/column-add','在右侧插入表格列')]
      if(table.rowDelete)rows.push(row('table/row-delete','删除当前表格行'))
      if(table.columnDelete)rows.push(row('table/column-delete','删除当前表格列'))
      if(table.columnMoveLeft)rows.push(row('table/column-move-left','当前列左移'))
      if(table.columnMoveRight)rows.push(row('table/column-move-right','当前列右移'))
      if(table.transpose)rows.push(row('table/transpose','行列互换'))
      if(table.chart)rows.push(row('table-chart','表格一键出图…',null,'preview'))
      groups.push({label:'表格',items:rows})
    }
  }
  return groups
}
export function menuPosition(x,y,width,height,viewportWidth,viewportHeight){
  return {left:Math.max(8,Math.min(x,viewportWidth-width-8)),top:Math.max(8,Math.min(y,viewportHeight-height-8))}
}
export function canHighlight(value){
  return Boolean(value&&value.length<=512&&value.trim()===value&&!/[`\[\]<>$*_\\=\r\n\t]/u.test(value))
}
export function sourceHighlight(text,from,to){
  const value=text.slice(from,to)
  if(!canHighlight(value))return null
  if(from>=2&&text.slice(from-2,from)==='=='&&text.slice(to,to+2)==='=='&&text[from-3]!=='='&&text[from-3]!=='\\'&&text[to+2]!=='='){
    return {from:from-2,to:to+2,insert:value,selectionFrom:from-2,selectionTo:to-2}
  }
  if(text[from-1]==='='||text[from-1]==='\\'||text[to]==='=')return null
  return {from,to,insert:'=='+value+'==',selectionFrom:from+2,selectionTo:to+2}
}
