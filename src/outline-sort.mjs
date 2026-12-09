import {isolateHistory} from '@codemirror/commands'
import {EditorView} from '@codemirror/view'
import {editorViewCtx} from '@milkdown/kit/core'
import {Fragment} from '@milkdown/kit/prose/model'
import {Selection} from '@milkdown/kit/prose/state'
import {closeHistory} from '@milkdown/kit/prose/history'
import {chapterSections,planChapterMove,siblingSections} from './outline-sort-model.mjs'
import './outline-sort.css'

function moveVisual(record,plan,rows){
 return record.editor.editor.action(ctx=>{
   const view=ctx.get(editorViewCtx),state=view.state,headings=[],blocks=[]
   state.doc.forEach((node,offset,index)=>{
     blocks.push({node,offset})
     if(node.type.name==='heading')headings.push({node,offset,index})
   })
   if(headings.length!==rows.length||headings.some((h,i)=>h.node.attrs.level!==rows[i].depth||
       (h.node.attrs.fixedAnchor??null)!==(rows[i].anchor??null)))return false
   const starts=new Map(rows.map((r,i)=>[r.from,headings[i]]))
   const first=starts.get(plan.from),last=starts.get(plan.to)
   if(!first)return false
   const chunks=new Map()
   for(const r of plan.range){
     const a=starts.get(r.from),b=starts.get(r.to)
     if(!a)return false
     chunks.set(r.line,blocks.slice(a.index,b?.index??blocks.length).map(x=>x.node))
   }
   const nodes=plan.order.flatMap(r=>chunks.get(r.line))
   let position=first.offset
   for(const row of plan.order){
     if(row.line===plan.origin)break
     for(const node of chunks.get(row.line))position+=node.nodeSize
   }
   const tr=closeHistory(state.tr).replaceWith(first.offset,last?.offset??state.doc.content.size,Fragment.fromArray(nodes))
   tr.setSelection(Selection.near(tr.doc.resolve(position+1))).scrollIntoView()
   view.dispatch(tr)
   view.dispatch(closeHistory(view.state.tr).setMeta('addToHistory',false))
   view.focus()
   return true
 })
}

export function mountOutlineSort({list,context,parse,blocked=()=>false,onChange=()=>{},notify=()=>{}}){
 const scope=new AbortController()
 const {signal}=scope
 let cache=null,drag=null,drop=null
 const active=()=>{
   const {record,draft}=context()
   const text=draft?.text
   if(!record||!text||record.manual)return null
   if(cache?.record!==record||cache?.text!==text){
     const rows=chapterSections(text,parse)
     const counts=new Map()
     for(const r of rows){
       const k=r.depth+':'+r.parent
       counts.set(k,(counts.get(k)??0)+1)
     }
     cache={record,text,rows,counts,byLine:new Map(rows.map(r=>[r.line,r]))}
   }
   return cache
 }
 const rowOf=target=>target instanceof Element?target.closest('button.outline-row[data-line]'):null
 function paint(){
   const c=active()
   for(const b of list.querySelectorAll(':scope > button.outline-row[data-line]')){
     const r=c?.byLine.get(Number(b.dataset.line))
     const can=Boolean(r&&c.counts.get(r.depth+':'+r.parent)>1)
     b.draggable=can
     if(can){
       b.classList.add('outline-sortable')
       b.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown')
       b.title=b.textContent+' · 拖动同级章节，或 Alt + ↑ / ↓ 调整顺序'
     }else{
       b.classList.remove('outline-sortable')
       b.removeAttribute('aria-keyshortcuts')
     }
   }
 }
 const observer=new MutationObserver(()=>{clear();paint()})
 observer.observe(list,{childList:true})
 function clearTarget(){if(drop)delete drop.el.dataset.outlineDrop;drop=null}
 function clear(){clearTarget();drag=null}
 function reorder(c,from,to,side){
   if(blocked()||active()!==c)return false
   const plan=planChapterMove(c.text,parse,from,to,side,c.rows)
   if(!plan)return false
   plan.origin=from
   if(c.record.kind==='split'){
     const cm=c.record.editor
     if(cm.state.doc.toString()!==c.text)return false
     cm.dispatch({changes:{from:plan.from,to:plan.to,insert:plan.insert},
       annotations:isolateHistory.of('full'),selection:{anchor:plan.at},
       effects:EditorView.scrollIntoView(plan.at,{y:'center'}),userEvent:'input.outline'})
     cm.focus()
   }else if(c.record.kind==='visual'){
     if(!moveVisual(c.record,plan,c.rows))return false
   }else return false
   onChange(c.record)
   notify('已调整章节顺序，可以撤销。')
   return true
 }
 list.addEventListener('dragstart',event=>{
   const el=rowOf(event.target),c=active()
   if(blocked()||!c||!el?.draggable||!event.dataTransfer){event.preventDefault();return}
   drag={c,from:Number(el.dataset.line)}
   event.dataTransfer.effectAllowed='move'
   // Deliberately omit chapter content and file paths from OS drag payload.
   event.dataTransfer.setData('application/x-inspiration-outline','chapter')
 },{signal})
 list.addEventListener('dragover',event=>{
   const el=rowOf(event.target)
   if(!drag||!el||blocked()){clearTarget();return}
   const line=Number(el.dataset.line)
   if(line===drag.from||!siblingSections(drag.c.rows,drag.from).some(r=>r.line===line)){clearTarget();return}
   const box=el.getBoundingClientRect(),side=event.clientY<(box.top+box.bottom)/2?'before':'after'
   clearTarget()
   drop={el,line,side}
   el.dataset.outlineDrop=side
   event.preventDefault()
   if(event.dataTransfer)event.dataTransfer.dropEffect='move'
 },{signal})
 list.addEventListener('dragleave',event=>{if(!list.contains(event.relatedTarget))clearTarget()},{signal})
 list.addEventListener('dragend',clear,{signal})
 list.addEventListener('drop',event=>{
   if(!drop||!drag)return
   event.preventDefault()
   const {c,from}=drag,{line,side}=drop
   clear()
   if(!reorder(c,from,line,side))notify('未移动章节。只能在同一父章节内调整同级标题。')
 },{signal})
 list.addEventListener('keydown',event=>{
   if(!event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||
       !['ArrowUp','ArrowDown'].includes(event.key))return
   const el=rowOf(event.target),c=active()
   if(!el?.draggable||!c||blocked())return
   const from=Number(el.dataset.line),siblings=siblingSections(c.rows,from)
   const index=siblings.findIndex(x=>x.line===from),up=event.key==='ArrowUp'
   const target=siblings[index+(up?-1:1)]
   event.preventDefault();event.stopPropagation()
   if(!target)return
   if(!reorder(c,from,target.line,up?'before':'after'))notify('未移动章节。请检查当前文档的标题结构。')
 },{signal})
 paint()
 return {refresh:paint,destroy:()=>{scope.abort();observer.disconnect();clear()}}
}
