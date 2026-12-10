import {closeHistory} from '@milkdown/kit/prose/history'
import {Selection} from '@milkdown/kit/prose/state'
import {TableMap} from '@milkdown/kit/prose/tables'

function cellRows({map,table}){
  const {width,height}=map
  if(width<1||width>48||height<1||height>299||height!==table.childCount)return null
  const result=[]
  for(let y=0;y<height;y++){
    const row=table.child(y)
    if(row.childCount!==width)return null
    const cells=[]
    for(let x=0;x<width;x++){
      const cell=row.child(x)
      if(cell.attrs.colspan!==1||cell.attrs.rowspan!==1)return null
      cells.push(cell)
    }
    result.push(cells)
  }
  return result
}
export function visualTableFeatures(scope){
  const usable=Boolean(cellRows(scope)),{map,left}=scope
  return {columnMoveLeft:usable&&left>0,columnMoveRight:usable&&left<map.width-1,
    transpose:usable&&map.width>1&&map.height>=2&&map.height<=48,
    chart:usable&&map.width>=2&&map.height>=2}
}
export function applyVisualTableOrganization(view,scope,action){
  const source=cellRows(scope)
  if(!source)return false
  const {table,start,map,top,left}=scope,state=view.state
  let nextRow=top,nextColumn=left,rows
  if(action==='transpose'){
    if(map.width<2||map.height<2||map.height>48)return false
    const {table_header_row,table_row,table_header,table_cell}=state.schema.nodes
    if(!table_header_row||!table_row||!table_header||!table_cell)return false
    rows=Array.from({length:map.width},(_,i)=>{
      const type=i===0?table_header:table_cell
      return (i===0?table_header_row:table_row).createChecked(null,source.map(row=>
        type.createChecked({...row[i].attrs,alignment:null,colwidth:null},row[i].content,row[i].marks)))
    })
    nextRow=left;nextColumn=top
  }else{
    if(action!=='column-move-left'&&action!=='column-move-right')return false
    nextColumn+=action==='column-move-left'?-1:1
    if(nextColumn<0||nextColumn>=map.width)return false
    rows=source.map((cells,i)=>{
      const before=table.child(i)
      ;[cells[left],cells[nextColumn]]=[cells[nextColumn],cells[left]]
      return before.type.createChecked(before.attrs,cells,before.marks)
    })
  }
  const next=table.type.createChecked(table.attrs,rows,table.marks)
  const tr=closeHistory(state.tr).replaceWith(start-1,start-1+table.nodeSize,next)
  const nextMap=TableMap.get(next)
  tr.setSelection(Selection.near(tr.doc.resolve(start+nextMap.map[nextRow*nextMap.width+nextColumn]+2),1))
  view.dispatch(tr.scrollIntoView())
  return true
}
function cellDisplay(cell){
  return cell.textBetween(0,cell.content.size,' ',leaf=>leaf.attrs.alt??' ').trim()
}
export function captureVisualTableChart(view,scope){
  const cells=cellRows(scope)
  if(!cells||cells.length<2||cells[0].length<2)return null
  const [headers,...rows]=cells.map(row=>row.map(cellDisplay))
  const {doc,schema}=view.state,end=scope.start-1+scope.table.nodeSize,$end=doc.resolve(end)
  const {image,paragraph}=schema.nodes
  if(!image||!paragraph||!$end.parent.canReplaceWith($end.index(),$end.index(),paragraph))return null
  return {headers,rows,insertImage(src,alt){
    if(view.state.doc!==doc)return false
    const imageBlock=paragraph.createChecked(null,image.create({src,alt}))
    const tr=closeHistory(view.state.tr).insert(end,imageBlock)
    if(!tr.docChanged)return false
    tr.setSelection(Selection.near(tr.doc.resolve(end+1),1))
    view.dispatch(tr.scrollIntoView());return true
  }}
}
