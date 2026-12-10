import {$prose} from '@milkdown/kit/utils'
import {Plugin,PluginKey} from '@milkdown/kit/prose/state'
import {Decoration,DecorationSet} from '@milkdown/kit/prose/view'
import {headingNumbers} from './chapter-export.mjs'
import './chapter-export.css'

const numberKey=new PluginKey('inspiration.headingNumbers')
export function visualHeadingNumbers(readEnabled){
  function make(state){
    if(!readEnabled())return DecorationSet.empty
    const rows=[]
    state.doc.descendants((node,at)=>{
      if(node.type.name==='heading')rows.push({depth:node.attrs.level,at,size:node.nodeSize})
    })
    const nums=headingNumbers(rows.map(row=>row.depth))
    return DecorationSet.create(state.doc,rows.map(({at,size},i)=>Decoration.node(at,at+size,{'data-note-heading-number':nums[i]})))
  }
  return $prose(()=>new Plugin({
    key:numberKey,
    state:{
      init:(_config,state)=>make(state),
      apply:(tr,previous,_old,state)=>tr.docChanged||tr.getMeta(numberKey)?make(state):previous
    },
    props:{decorations:state=>numberKey.getState(state)}
  }))
}
export function refreshVisualHeadingNumbers(view){
  if(view&&numberKey.getState(view.state))view.dispatch(view.state.tr.setMeta(numberKey,true).setMeta('addToHistory',false))
}

export function mountOutlineExport({list,blocked=()=>false,onExport}){
  const scope=new AbortController(),{signal}=scope
  const menu=document.createElement('div')
  menu.popover='auto'
  menu.className='note-chapter-menu'
  menu.setAttribute('role','menu')
  menu.setAttribute('aria-label','章节操作')
  const action=document.createElement('button')
  action.type='button'
  action.setAttribute('role','menuitem')
  action.textContent='导出此章节…'
  menu.append(action)
  document.body.append(menu)
  let anchor=null
  const target=event=>event.target instanceof Element?event.target.closest('button.outline-row[data-line]'):null
  function show(row,x,y){
    if(!row||blocked())return
    menu.hidePopover()
    anchor=row
    menu.showPopover({source:row})
    menu.style.left=Math.max(8,Math.min(x,window.innerWidth-menu.offsetWidth-8))+'px'
    menu.style.top=Math.max(8,Math.min(y,window.innerHeight-menu.offsetHeight-8))+'px'
    action.focus()
  }
  list.addEventListener('contextmenu',event=>{
    const row=target(event)
    if(!row)return
    event.preventDefault()
    const box=row.getBoundingClientRect()
    show(row,event.clientX||box.left,event.clientY||box.bottom)
  },{signal})
  list.addEventListener('keydown',event=>{
    if(event.key!=='ContextMenu'&&!(event.shiftKey&&event.key==='F10'))return
    const row=target(event)
    if(!row)return
    event.preventDefault()
    const box=row.getBoundingClientRect()
    show(row,box.left,box.bottom)
  },{signal})
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      event.preventDefault()
      event.stopPropagation()
      menu.hidePopover()
      anchor?.focus()
    }else if(['ArrowUp','ArrowDown','Home','End'].includes(event.key)){
      event.preventDefault();action.focus()
    }
  },{signal})
  action.addEventListener('click',()=>{
    menu.hidePopover()
    if(anchor?.isConnected&&!blocked())onExport(Number(anchor.dataset.line),anchor)
  },{signal})
  const observer=new MutationObserver(()=>{if(anchor&&!anchor.isConnected)menu.hidePopover()})
  observer.observe(list,{childList:true})
  return {destroy(){scope.abort();observer.disconnect();menu.remove()}}
}
