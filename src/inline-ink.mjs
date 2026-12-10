import MarkdownIt from 'markdown-it'
import {isolateHistory} from '@codemirror/commands'
import {editorViewCtx,remarkStringifyOptionsCtx} from '@milkdown/kit/core'
import {closeHistory} from '@milkdown/kit/prose/history'
import {$markSchema,$remark} from '@milkdown/kit/utils'
import {inkKinds,inkColors,inkAttributes,inkMarkdown,markdownInlineInk,remarkInkTree,sourceInkChange,validInk} from './inline-ink-model.mjs'
import {markdownInlineExtensions} from './inline-extensions.mjs'
import './inline-ink-marks.css'
import './inline-ink.css'

export {markdownInlineInk}
const inkMark=$markSchema('noteInk',()=>({
  attrs:{kind:{default:'highlight'},color:{default:'amber'}},inclusive:false,excludes:'noteInk inlineCode',
  parseDOM:[{tag:'mark[data-note-ink][data-note-ink-color]',getAttrs:el=>{
    const attrs={kind:el.dataset.noteInk,color:el.dataset.noteInkColor}
    return validInk(attrs)?attrs:false
  }}],
  toDOM:mark=>['mark',inkAttributes(mark.attrs),0],
  parseMarkdown:{match:n=>n.type==='noteInk',runner:(state,node,type)=>{
    const attrs={kind:node.kind,color:node.color}
    if(validInk(attrs))state.openMark(type,attrs).next(node.children).closeMark(type)
    else state.next(node.children)
  }},
  toMarkdown:{match:mark=>mark.type.name==='noteInk',runner:(state,mark)=>{state.withMark(mark,'noteInk',undefined,mark.attrs)}}
}))
const remarkInk=$remark('inspirationRemarkInk',()=>()=>remarkInkTree)
export function installInlineInk(editor){
  editor.editor.config(ctx=>ctx.update(remarkStringifyOptionsCtx,opts=>({...opts,handlers:{...opts.handlers,noteInk:(node,_parent,state,info)=>{
    const text=node.children?.every(child=>child.type==='text')?node.children.map(child=>child.value).join(''):null
    return inkMarkdown(text,node)??state.containerPhrasing(node,info)
  }}}))).use(remarkInk).use(inkMark)
}

const sourceMd=new MarkdownIt({html:false}).use(markdownInlineExtensions).use(markdownInlineInk)
function visualSelection(record){
  const view=record.editor.editor.action(ctx=>ctx.get(editorViewCtx))
  const {selection,doc}=view.state,{from,to,$from,$to}=selection,type=view.state.schema.marks.noteInk
  if(!view.editable||!type||selection.empty||!$from.sameParent($to)||!$from.parent.isTextblock||$from.parent.type.spec.code)return null
  const text=doc.textBetween(from,to,'\n','\uFFFC')
  if(!inkMarkdown(text,{kind:'circle',color:'blue'})||text.includes('\uFFFC'))return null
  let compatible=true,hasInk=false
  doc.nodesBetween(from,to,node=>{
    if(node.isInline&&!node.isText){compatible=false;return}
    if(!node.isText)return
    if(node.marks.some(m=>m.type!==type)){compatible=false;return}
    hasInk||=Boolean(type.isInSet(node.marks))
  })
  if(!compatible)return null
  return {from,to,doc,view,hasInk,valid:()=>view.state.doc===doc&&view.state.selection.eq(selection),apply(attrs){
    if(!this.valid()||attrs&&!validInk(attrs))return false
    const tr=closeHistory(view.state.tr).removeMark(from,to,type)
    if(attrs)tr.addMark(from,to,type.create(attrs))
    if(tr.docChanged)view.dispatch(tr)
    return true
  },coords:()=>[view.coordsAtPos(from),view.coordsAtPos(to)]}
}
function splitSelection(record,md){
  const view=record.editor,{doc,selection:{main:s}}=view.state
  if(s.empty||view.state.readOnly||doc.length>240000||s.to-s.from>500||doc.lineAt(s.from).number!==doc.lineAt(s.to).number)return null
  const {from,to}=s,text=doc.sliceString(from,to)
  if(!inkMarkdown(text,{kind:'circle',color:'blue'}))return null
  const line=doc.lineAt(from)
  const hasInk=line.text.includes('<mark data-note-ink=')
  return {from,to,doc,view,hasInk,valid:()=>view.state.doc===doc&&view.state.selection.main.eq(s),apply(attrs){
    if(!this.valid())return false
    const change=sourceInkChange(md,doc.toString(),from,to,attrs)
    if(!change)return false
    view.dispatch({changes:change,selection:{anchor:change.from+change.insert.length},
      annotations:isolateHistory.of('full'),userEvent:'input.ink'})
    return true
  },coords:()=>[view.coordsAtPos(from),view.coordsAtPos(to)]}
}
function el(name,attrs={},label=''){
  const n=document.createElement(name)
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value)
  if(label)n.textContent=label
  return n
}
export function mountInlineInk({root,current,blocked=()=>false,onChange=()=>{},notify=()=>{},md=sourceMd}){
  const toolbar=el('div',{class:'inline-ink-toolbar',popover:'manual',role:'toolbar','aria-label':'正文手绘标注'})
  const heading=el('span',{class:'inline-ink-caption'},'手绘标注')
  const kinds=el('div',{class:'inline-ink-options',role:'group','aria-label':'笔触'})
  const colors=el('div',{class:'inline-ink-swatches',role:'group','aria-label':'颜色'})
  const remove=el('button',{type:'button',class:'inline-ink-remove'},'移除')
  toolbar.append(heading,kinds,colors,remove);root.ownerDocument.body.append(toolbar)
  const state={record:null,selection:null,color:'amber',hidden:null}
  const swatches=new Map()
  let frame=0,dragging=false
  const shown=()=>toolbar.matches(':popover-open')
  function close(dismiss=false){
    if(dismiss&&state.selection)state.hidden=state.selection
    if(shown())toolbar.hidePopover()
    state.selection=null;state.record=null
  }
  function actions(){return [...toolbar.querySelectorAll('button:not(:disabled)')]}
  function commit(kind){
    if(!state.selection||state.record!==current()||blocked())return close()
    const pick=state.selection
    if(!pick.apply(kind?{kind,color:state.color}:null)){
      notify('此选区不能安全标注，请选择一段普通文字。');close(true);return
    }
    close(true)
    state.hidden={doc:pick.view.state.doc,from:pick.from,to:pick.to}
    pick.view.focus();onChange()
  }
  for(const [kind,label] of Object.entries(inkKinds)){
    const b=el('button',{type:'button','aria-label':label,title:label})
    b.append(el('mark',{'aria-hidden':'true',...inkAttributes({kind,color:'violet'})},'Aa'),el('span',{},label))
    b.onclick=()=>commit(kind);kinds.append(b)
  }
  for(const [color,label] of Object.entries(inkColors)){
    const b=el('button',{type:'button',class:'inline-ink-color','aria-label':label,title:label,'data-swatch':color})
    b.onclick=()=>{state.color=color;for(const [k,n] of swatches)n.setAttribute('aria-pressed',String(k===color))}
    b.setAttribute('aria-pressed',String(color===state.color));swatches.set(color,b);colors.append(b)
  }
  remove.onclick=()=>commit(null)
  toolbar.addEventListener('mousedown',e=>{if(e.button===0)e.preventDefault()})
  toolbar.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation()
      const view=state.selection?.view
      close(true);view?.focus();return
    }
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    const buttons=actions(),active=buttons.indexOf(document.activeElement)
    e.preventDefault()
    buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(active+buttons.length+(e.key==='ArrowLeft'?-1:1))%buttons.length]?.focus()
  })
  function refresh(focus=false){
    if(blocked()||dragging)return close()
    const record=current()
    if(!record)return close()
    const active=root.ownerDocument.activeElement
    if(!root.contains(active)&&!toolbar.contains(active))return close()
    if(toolbar.contains(active)&&shown()&&!focus)return
    const selection=record.kind==='split'?splitSelection(record,md):record.kind==='visual'?visualSelection(record):null
    if(!selection||!focus&&state.hidden?.doc===selection.doc&&state.hidden.from===selection.from&&state.hidden.to===selection.to)return close()
    const [start,last]=selection.coords()
    if(!start||!last)return close()
    const pane=selection.view.dom.closest('.pane')?.getBoundingClientRect()
    if(pane&&(last.bottom<pane.top||start.top>pane.bottom))return close()
    state.record=record;state.selection=selection
    remove.disabled=!selection.hasInk
    if(!shown())toolbar.showPopover()
    const right=Math.max(start.right,last.right)+14
    const beside=Math.abs(start.top-last.top)<3&&right+toolbar.offsetWidth+8<=Math.min(innerWidth,pane?.right??innerWidth)
    const left=beside?right:Math.max(8,Math.min(start.left,innerWidth-toolbar.offsetWidth-8))
    const top=beside?Math.min(start.top-4,innerHeight-toolbar.offsetHeight-8):
      start.top-toolbar.offsetHeight-7>=8?start.top-toolbar.offsetHeight-7:Math.min(last.bottom+7,innerHeight-toolbar.offsetHeight-8)
    toolbar.style.left=left+'px';toolbar.style.top=Math.max(8,top)+'px'
    if(focus)actions()[0]?.focus({preventScroll:true})
  }
  function schedule(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;refresh()})
  }
  root.ownerDocument.addEventListener('selectionchange',schedule)
  root.addEventListener('pointerdown',e=>{if(e.button!==0){close(true);return}dragging=true;state.hidden=null;close()})
  root.ownerDocument.addEventListener('pointerup',()=>{dragging=false;schedule()})
  root.ownerDocument.addEventListener('pointercancel',()=>{dragging=false;schedule()})
  root.ownerDocument.addEventListener('pointerdown',e=>{if(!toolbar.contains(e.target)&&!root.contains(e.target))close(true)})
  root.addEventListener('keyup',schedule)
  root.addEventListener('scroll',schedule,true)
  window.addEventListener('resize',schedule)
  root.addEventListener('keydown',e=>{
    if(e.isComposing)return
    if(e.altKey&&(e.ctrlKey||e.metaKey)&&e.code==='KeyI'){
      e.preventDefault();e.stopPropagation();refresh(true)
    }else if(e.key==='Escape'&&shown()){
      e.preventDefault();e.stopImmediatePropagation();close(true)
    }
  },true)
  return {close}
}
