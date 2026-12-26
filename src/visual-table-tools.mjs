import {closeHistory,isHistoryTransaction,redoDepth} from '@milkdown/kit/prose/history'
import {Selection} from '@milkdown/kit/prose/state'
import {addColumn,cellAround,selectedRect,TableMap} from '@milkdown/kit/prose/tables'
import {addRowWithAlignment} from '@milkdown/kit/preset/gfm'

// After consecutive undos ProseMirror can put the redo cursor *after* the
// restored row. Remember only positions inside removed empty cells, per editor.
export function tableHistoryCursor(){
  const positions=new Map()
  return (transactions,before,after)=>{
    const change=transactions.find(isHistoryTransaction)
    if(!change)return
    const depth=redoDepth(after)
    if(depth>redoDepth(before)){
      positions.delete(depth)
      const cursor=before.selection.$cursor
      if(cursor?.parent.content.size===0&&cellAround(cursor)&&change.mapping.mapResult(cursor.pos).deletedAcross)
        positions.set(depth,cursor.pos)
      return
    }
    const pos=positions.get(depth+1)
    positions.delete(depth+1)
    if(!pos||pos>=after.doc.content.size||after.selection.head===pos)return
    const target=after.doc.resolve(pos)
    if(target.parent.isTextblock&&!target.parent.content.size&&cellAround(target)&&change.mapping.invert().mapResult(pos).deletedAcross)
      return after.tr.setSelection(Selection.near(target)).scrollIntoView()
  }
}

// Insert and focus in one transaction so undo restores the original text cursor.
function enterVisualCell(view,{tableStart,top,left},tr){
  const table=tr.doc.nodeAt(tableStart-1)
  if(table?.type.name!=='table')return false
  const map=TableMap.get(table)
  if(left<0||left>=map.width||top<0||top>=map.height)return false
  const pos=tableStart+map.map[top*map.width+left]
  tr.setSelection(Selection.near(tr.doc.resolve(pos+2)))
  view.dispatch(closeHistory(tr).scrollIntoView())
  // Undo typing separately from the insertion, as after a drag.
  view.dispatch(closeHistory(view.state.tr))
  view.nodeDOM?.(pos)?.scrollIntoView({block:'nearest',inline:'nearest'})
  return true
}

export function addVisualColumn(view,rect=selectedRect(view.state)){
  const {tableStart,top,right}=rect
  return enterVisualCell(view,{tableStart,top,left:right},addColumn(view.state.tr,rect,right))
}

export function addVisualRow(view,ctx,rect=selectedRect(view.state)){
  const {tableStart,bottom,left}=rect
  return enterVisualCell(view,{tableStart,top:bottom,left},addRowWithAlignment(ctx,view.state.tr,rect,bottom))
}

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

// Move immutable nodes, not copied display text, so every mark and column
// alignment travels with its cell. The leading row is the Markdown header.
export function moveVisualTable(view,pos,table,axis,from,to){
  const {state}=view, {doc}=state
  if(!view.editable||!Number.isInteger(pos)||pos<0||doc.nodeAt(pos)!==table||table.type.name!=='table')return false
  const map=TableMap.get(table),source=cellRows({map,table})
  const rowAxis=axis==='row'
  if(!source||!rowAxis&&axis!=='column'||!Number.isInteger(from)||!Number.isInteger(to))return false
  const low=rowAxis?1:0,end=rowAxis?map.height:map.width
  if(from<low||from>=end||to<low||to>=end||from===to)return false
  function move(items){
    const out=items.slice(),[selected]=out.splice(from,1)
    out.splice(to,0,selected)
    return out
  }
  const before=Array.from({length:map.height},(_,i)=>table.child(i))
  const rows=rowAxis?move(before):before.map((row,i)=>row.type.createChecked(row.attrs,move(source[i]),row.marks))
  const next=table.type.createChecked(table.attrs,rows,table.marks)
  const start=pos+1
  const tr=closeHistory(state.tr).replaceWith(pos,pos+table.nodeSize,next)
  const nextMap=TableMap.get(next)
  const oldHead=state.selection.$head
  let row=0,column=0
  // Keep the caret in the corresponding cell where possible.
  for(let i=oldHead.depth;i>0;i--){
    if(oldHead.node(i).type.spec.tableRole==='cell'||oldHead.node(i).type.spec.tableRole==='header_cell'){
      const offset=oldHead.before(i)-start
      if(map.map.includes(offset)){
        const old=map.findCell(offset);row=old.top;column=old.left
      }
      break
    }
  }
  if(rowAxis)row=to
  else column=to
  const cursor=start+nextMap.map[row*map.width+column]+2
  tr.setSelection(Selection.near(tr.doc.resolve(cursor),1))
  view.dispatch(tr.scrollIntoView())
  // Keep typing immediately after the move in a separate undo group.
  view.dispatch(closeHistory(view.state.tr))
  return true
}
