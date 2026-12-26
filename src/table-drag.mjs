import {editorViewCtx} from '@milkdown/kit/core'
import {Plugin,TextSelection} from '@milkdown/kit/prose/state'
import {CellSelection,isInTable,selectedRect,selectionCell,TableMap} from '@milkdown/kit/prose/tables'
import {$prose} from '@milkdown/kit/utils'
import {addVisualColumn,addVisualRow,moveVisualTable,tableHistoryCursor} from './visual-table-tools.mjs'
import './table-drag.css'

const handleSelector='[data-role="col-drag-handle"],[data-role="row-drag-handle"]'
const wrapperSelector='.milkdown-table-block'
const contentSelector='tbody[data-content-dom]'
function revealTableCell(view){
  // Tab selects the text in a cell. It needs the same local scroll as typing.
  const {selection}=view.state
  if(!(selection instanceof TextSelection)||!selection.$from.sameParent(selection.$to)||!isInTable(view.state))return
  const cell=view.nodeDOM(selectionCell(view.state).pos)
  const wrap=cell?.closest('.table-wrapper')
  if(!wrap||wrap.scrollWidth<=wrap.clientWidth)return
  const box=cell.getBoundingClientRect(),bounds=wrap.getBoundingClientRect()
  if(box.width>bounds.width)return
  const dx=Math.min(0,box.left-bounds.left)+Math.max(0,box.right-bounds.right)
  if(Math.abs(dx)>.5)wrap.scrollLeft+=dx
}

export const tableCaret=$prose(()=>new Plugin({
  appendTransaction:tableHistoryCursor(),
  props:{
    attributes:state=>state.selection.$cursor&&isInTable(state)?{'data-table-caret':'true'}:{},
    handleScrollToSelection(view){
      // Leave vertical movement and extra-wide cells to ProseMirror.
      revealTableCell(view)
      return false
    }
  },
  view:()=>({
    update(view,prev){
      // Exiting a row/column selection can remount the table without a scroll request.
      if(prev.selection instanceof CellSelection&&view.state.selection instanceof TextSelection)
        queueMicrotask(()=>{if(!view.isDestroyed)revealTableCell(view)})
    }
  })
}))

function hideTableHandles(block){
  for(const el of block.querySelectorAll('.milkdown-table-block :is(.handle,.button-group)[data-show=true]'))el.dataset.show='false'
}

function fitTableMenu(block){
  const menu=block.querySelector('.cell-handle[data-show=true] .button-group[data-show=true]')
  const handle=menu?.closest('.cell-handle')
  if(!handle?.offsetParent)return
  const pane=block.closest('.pane')
  menu.toggleAttribute('data-below',handle.getBoundingClientRect().top-pane.getBoundingClientRect().top<menu.offsetHeight+10)
  if(handle.dataset.role!=='col-drag-handle')return
  const cell=block.querySelector('th.selectedCell')
  if(!cell)return
  const bounds=block.getBoundingClientRect(),box=cell.getBoundingClientRect()
  const center=box.left+box.width/2
  if(center<bounds.left||center>bounds.right)return hideTableHandles(block)
  handle.style.left=center-handle.offsetParent.getBoundingClientRect().left-handle.offsetWidth/2+'px'
  const half=menu.offsetWidth/2
  const shift=Math.min(bounds.right-center-half,Math.max(0,bounds.left-center+half))
  menu.style.translate=shift+'px'
}

// At a row boundary, prefer the active column, then the first fully visible one.
function rowInputColumn(wrap,view){
  const {left,right}=wrap.getBoundingClientRect()
  const visible=cell=>{
    const box=cell.getBoundingClientRect()
    return box.left>=left-1&&box.right<=right+1
  }
  if(isInTable(view.state)){
    const cell=view.nodeDOM(selectionCell(view.state).pos)
    if(cell&&wrap.contains(cell)&&visible(cell))return cell.cellIndex
  }
  return Math.max(0,Array.from(wrap.querySelectorAll('table.children th')).findIndex(visible))
}

function viewFor(record){
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>ctx.get(editorViewCtx))
}
function scopeFor(view,wrapper){
  const body=wrapper.querySelector(contentSelector)
  if(!body)return null
  try{
    const $inside=view.state.doc.resolve(view.posAtDOM(body,0))
    for(let n=$inside.depth;n>0;n--)
      if($inside.node(n).type.name==='table'&&view.nodeDOM($inside.before(n))===wrapper)
        return {table:$inside.node(n),pos:$inside.before(n),body}
  }catch{/* disconnected editor */}
  return null
}
function grid(scope,axis){
  const body=scope.body
  return Array.from(axis==='row'?body.rows:body.rows[0]?.cells??[]).map(el=>el.getBoundingClientRect())
}
// The stock + action temporarily selects the neighbouring row or column.
// Undo would restore that selection and the next keystroke would replace it.
function insertAtHandle(ctx,line){
  const view=ctx.get(editorViewCtx),block=line.closest(wrapperSelector)
  const scope=view.editable&&scopeFor(view,block)
  if(!scope||view.composing||line.dataset.show!=='true')return
  const row=line.dataset.role==='x-line-drag-handle'
  const cells=grid(scope,row?'row':'column')
  const [start,end]=row?['top','bottom']:['left','right']
  const boundary=line.getBoundingClientRect()[start]
  // Match the actual painted edge, including fractional scaling and scroll.
  let at=cells.findIndex(cell=>Math.abs(cell[start]-boundary)<2)
  if(at<0&&Math.abs(cells.at(-1)?.[end]-boundary)<2)at=cells.length
  if(at<(row?1:0))return
  const rect={table:scope.table,tableStart:scope.pos+1,map:TableMap.get(scope.table)}
  const inserted=row
    ?addVisualRow(view,ctx,{...rect,bottom:at,left:rowInputColumn(line.closest('.table-wrapper'),view)})
    :addVisualColumn(view,{...rect,right:at,top:0})
  if(inserted){hideTableHandles(block);view.focus()}
}
function hit(rects,axis,value){
  const names=axis==='row'?['top','bottom']:['left','right']
  return rects.findIndex(r=>value>=r[names[0]]&&value<r[names[1]])
}

export function mountTableDrag({root,current,blocked=()=>false,onChange=()=>{}}){
  const doc=root.ownerDocument,win=doc.defaultView
  const rail=doc.createElement('span');rail.className='note-table-drop-rail';rail.hidden=true;rail.setAttribute('aria-hidden','true')
  const status=doc.createElement('span');status.className='note-table-drag-status';status.setAttribute('role','status')
  root.after(status,rail)
  const controller=new AbortController(),{signal}=controller
  let drag=null,suppress=null,rowScroll=0
  function clear(){
    if(drag)drag.handle.removeAttribute('data-note-table-dragging')
    drag=null;rail.hidden=true
  }
  function paint(event){
    const d=drag
    if(!d||!d.moving)return -1
    if(blocked()||current()!==d.record||d.view.state.doc!==d.snapshot||!d.scope.body.isConnected){
      clear();return -1
    }
    const row=d.axis==='row',value=row?event.clientY:event.clientX
    if(!d.geometry){
      const rect=d.scope.body.getBoundingClientRect()
      d.geometry={rect,pane:d.scope.body.closest('.pane')?.getBoundingClientRect()??rect,cells:grid(d.scope,d.axis)}
    }
    const {rect,pane,cells}=d.geometry
    const withinPane=event.clientX>=pane.left&&event.clientX<=pane.right&&event.clientY>=pane.top&&event.clientY<=pane.bottom
    const inside=withinPane&&(row?event.clientX>=rect.left-24&&event.clientX<=rect.right+24:
      event.clientY>=rect.top-30&&event.clientY<=rect.bottom+14)
    const target=inside?hit(cells,d.axis,value):-1
    if(target<(row?1:0)||target===d.from){rail.hidden=true;return -1}
    const edge=cells[target]
    rail.dataset.axis=d.axis
    const lead=target<d.from
    if(row){
      rail.style.left=Math.max(pane.left,rect.left)+'px'
      rail.style.top=(lead?edge.top:edge.bottom)+'px'
      rail.style.width=Math.max(0,Math.min(pane.right,rect.right)-Math.max(pane.left,rect.left))+'px'
      rail.style.height=''
    }else{
      rail.style.left=(lead?edge.left:edge.right)+'px'
      rail.style.top=Math.max(pane.top,rect.top)+'px'
      rail.style.height=Math.max(0,Math.min(pane.bottom,rect.bottom)-Math.max(pane.top,rect.top))+'px'
      rail.style.width=''
    }
    rail.hidden=false
    return target
  }
  function announce(axis,target){
    status.textContent=axis==='row'?'已移到第 '+target+' 个正文行。':'已移到第 '+(target+1)+' 列。'
  }
  function pointerDown(e){
    const handle=e.target.closest?.(handleSelector)
    if(e.button!==0||!e.isPrimary||!handle||e.target.closest('button')||blocked())return
    const record=current(),view=viewFor(record),scope=view?.editable&&scopeFor(view,handle.closest(wrapperSelector))
    if(!scope)return
    const axis=handle.dataset.role==='row-drag-handle'?'row':'column'
    const rect=handle.getBoundingClientRect(),value=axis==='row'?rect.top+rect.height/2:rect.left+rect.width/2
    const from=hit(grid(scope,axis),axis,value)
    if(from<(axis==='row'?1:0))return
    drag={record,view,scope,handle,from,axis,id:e.pointerId,x:e.clientX,y:e.clientY,snapshot:view.state.doc,moving:false}
    e.preventDefault()
  }
  function pointerMove(e){
    const d=drag
    if(!d){
      const handle=e.target.closest?.(handleSelector)
      if(handle&&!handle.title)handle.title='拖动重排；在单元格内按 Alt+Shift+方向键也可移动'
      return
    }
    if(e.pointerId!==d.id)return
    if(!d.moving&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return
    if(!d.moving){d.moving=true;d.handle.dataset.noteTableDragging='true'}
    e.preventDefault();e.stopPropagation()
    paint(e)
  }
  function pointerUp(e){
    const d=drag
    if(!d||e.pointerId!==d.id)return
    const to=paint(e)
    clear()
    if(!d.moving)return
    const token={wrapper:d.scope.body.closest(wrapperSelector)}
    suppress=token
    win.setTimeout(()=>{if(suppress===token)suppress=null},120)
    if(to<0)return
    if(moveVisualTable(d.view,d.scope.pos,d.scope.table,d.axis,d.from,to)){
      d.view.focus();onChange();announce(d.axis,to)
    }
  }
  const listen=(target,name,handler,capture=false)=>target.addEventListener(name,handler,{capture,signal})
  listen(root,'pointerdown',pointerDown,true)
  listen(win,'pointermove',pointerMove,true)
  listen(win,'pointerup',pointerUp,true)
  listen(win,'pointercancel',clear,true)
  listen(win,'blur',clear)
  listen(root,'dragstart',e=>{if(e.target.closest?.(handleSelector)){e.preventDefault();e.stopImmediatePropagation()}},true)
  listen(root,'click',e=>{
    if(suppress&&e.target.closest?.(wrapperSelector)===suppress.wrapper){
      suppress=null;e.preventDefault();e.stopImmediatePropagation();return
    }
    const insert=e.target.closest?.('.line-handle .add-button')
    if(insert){
      e.preventDefault();e.stopImmediatePropagation()
      const record=current()
      if(!blocked()&&record?.kind==='visual')
        record.editor.editor.action(ctx=>insertAtHandle(ctx,insert.closest('.line-handle')))
      return
    }
    const handle=e.target.closest?.('[data-role="row-drag-handle"]')
    if(handle)rowScroll=handle.closest(wrapperSelector).querySelector('.table-wrapper').scrollLeft
  },true)
  listen(root,'click',e=>{
    const handle=!e.target.closest('button')&&e.target.closest(handleSelector)
    if(!handle||blocked())return
    const row=handle.dataset.role==='row-drag-handle'
    const view=viewFor(current())
    if(!view?.editable||!(row?view.state.selection.isRowSelection?.():view.state.selection.isColSelection?.()))return
    const rect=selectedRect(view.state)
    const block=view.nodeDOM(rect.tableStart-1)
    if(!block)return
    // Selection remounts the table. Keep the visible columns for row actions.
    if(row)block.querySelector('.table-wrapper').scrollLeft=rowScroll
    else block.querySelector('th.selectedCell')?.scrollIntoView({block:'nearest',inline:'nearest'})
    win.requestAnimationFrame(()=>{if(block.isConnected)fitTableMenu(block)})
  })
  function invalidate(e){
    if(drag)drag.geometry=null
    rail.hidden=true
    if(!e.target.matches?.('.table-wrapper')||!root.contains(e.target))return
    const block=e.target.closest(wrapperSelector)
    if(!block)return
    if(block.querySelector('.button-group[data-show=true]'))fitTableMenu(block)
    else hideTableHandles(block)
  }
  listen(win,'scroll',invalidate,true)
  // Changing the outline or sidebar can resize the editor without a window resize.
  const resize=new win.ResizeObserver(()=>{
    if(drag)drag.geometry=null
    rail.hidden=true
    hideTableHandles(root)
    const view=viewFor(current())
    if(view?.hasFocus())revealTableCell(view)
  })
  resize.observe(root)
  listen(win,'keydown',e=>{
    if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();clear();return}
    if(!root.contains(e.target)||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.isComposing||blocked())return
    const key=e.key
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key))return
    const view=viewFor(current())
    if(!view?.editable||view.composing||!isInTable(view.state))return
    const cell=selectionCell(view.state),table=cell.node(-1),start=cell.start(-1)
    const {top,left}=TableMap.get(table).findCell(cell.pos-start)
    const axis=key==='ArrowLeft'||key==='ArrowRight'?'column':'row'
    const from=axis==='row'?top:left,to=from+(key==='ArrowLeft'||key==='ArrowUp'?-1:1)
    if(!moveVisualTable(view,start-1,table,axis,from,to))return
    e.preventDefault();e.stopImmediatePropagation()
    onChange();announce(axis,to)
  },true)
  return {destroy(){clear();resize.disconnect();controller.abort();rail.remove();status.remove()}}
}
