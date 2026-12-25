import { Plugin,PluginKey } from '@milkdown/kit/prose/state'
import { Decoration,DecorationSet } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { foldSections,foldVisibility } from './chapter-fold-model.mjs'
import './chapter-fold.css'

const editorFolds=new WeakMap()
const previewFolds=new WeakMap()
const foldKey=new PluginKey('inspirationChapterFolds')
const hiddenClass='chapter-fold-hidden'
function makeButton(closed,click){
  const b=document.createElement('button')
  b.type='button';b.contentEditable='false';b.className='chapter-fold-toggle'
  const ns='http://www.w3.org/2000/svg'
  const glyph=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'path')
  glyph.setAttribute('viewBox','0 0 16 16')
  glyph.setAttribute('class','chapter-fold-glyph')
  glyph.setAttribute('aria-hidden','true')
  glyph.setAttribute('focusable','false')
  line.setAttribute('d','M6 3.8 10.2 8 6 12.2')
  line.setAttribute('fill','none')
  line.setAttribute('stroke','currentColor')
  line.setAttribute('stroke-width','1.6')
  line.setAttribute('stroke-linecap','round')
  line.setAttribute('stroke-linejoin','round')
  glyph.append(line);b.append(glyph)
  function update(value){
    b.setAttribute('aria-expanded',String(!value))
    b.setAttribute('aria-label',value?'展开本节':'折叠本节')
    b.title=value?'展开本节':'折叠本节'
  }
  update(closed)
  b.addEventListener('mousedown',event=>event.preventDefault())
  b.addEventListener('click',event=>{
    event.preventDefault()
    event.stopPropagation()
    click(event.detail===0)
  })
  return {button:b,update}
}
function geometry(doc){
  const rows=[]
  doc.forEach((node,pos)=>rows.push({node,pos,level:node.type.name==='heading'?Number(node.attrs.level):0}))
  return {rows,sections:foldSections(rows)}
}
function byPosition(rows,pos){
  let lo=0,hi=rows.length-1
  while(lo<=hi){const mid=(lo+hi)>>1;if(rows[mid].pos<=pos)lo=mid+1;else hi=mid-1}
  return hi
}
function layout(doc,closed,geo){
  const {rows,sections}=geo
  const indexed=new Set(rows.flatMap((r,i)=>closed.has(r.pos)?[i]:[]))
  const visibility=foldVisibility(sections,indexed)
  const marks=[]
  for(const i of visibility.keys()){
    const r=rows[i]
    marks.push(Decoration.node(r.pos,r.pos+r.node.nodeSize,{class:hiddenClass}))
  }
  for(const [id] of sections){
    const r=rows[id],isClosed=indexed.has(id)
    marks.push(Decoration.node(r.pos,r.pos+r.node.nodeSize,{class:'chapter-fold-heading','aria-label':r.node.textContent||'未命名标题'}))
    marks.push(Decoration.widget(r.pos+1,(view,getPos)=>{
      const {button}=makeButton(isClosed,restoreFocus=>{
        const point=getPos()
        if(!Number.isInteger(point))return
        view.dispatch(view.state.tr.setMeta(foldKey,{toggle:point-1}).setMeta('addToHistory',false))
        // Only restore keyboard focus when ProseMirror replaces the button.
        if(restoreFocus)view.nodeDOM(point-1)?.querySelector('.chapter-fold-toggle')?.focus({preventScroll:true})
      })
      return button
    },{key:'chapter-fold-'+(isClosed?'closed':'open'),side:-1,ignoreSelection:true,stopEvent:()=>true}))
  }
  return {geo,closed,visibility,decorations:DecorationSet.create(doc,marks)}
}
const visualPlugin=$prose(()=>new Plugin({
  key:foldKey,
  state:{
    init:(_p,state)=>layout(state.doc,new Set(),geometry(state.doc)),
    apply(tr,previous){
      const request=tr.getMeta(foldKey)
      if(!tr.docChanged&&!tr.selectionSet&&!request)return previous
      if(!tr.docChanged&&!request&&!previous.closed.size)return previous
      const geo=tr.docChanged?geometry(tr.doc):previous.geo
      const counts=new Set([...geo.sections.keys()].map(i=>geo.rows[i].pos))
      const closed=new Set()
      for(const pos of previous.closed){
        const next=tr.docChanged?tr.mapping.mapResult(pos,1):{pos,deleted:false}
        if(!next.deleted&&counts.has(next.pos))closed.add(next.pos)
      }
      if(request?.toggle!=null&&counts.has(request.toggle)){
        if(closed.has(request.toggle))closed.delete(request.toggle)
        else closed.add(request.toggle)
      }
      for(const point of request?.reveal??[])closed.delete(point)
      if(!request&&tr.selectionSet&&closed.size){
        // Keyboard movement/search must never leave the caret in concealed content.
        for(const pos of [tr.selection.from,tr.selection.to]){
          const index=byPosition(geo.rows,pos)
          for(const [key,{from,to}] of geo.sections)if(index>=from&&index<to)closed.delete(geo.rows[key].pos)
        }
      }
      return layout(tr.doc,closed,geo)
    }
  },
  props:{decorations:state=>foldKey.getState(state).decorations},
  view(view){
    editorFolds.set(view.dom,view)
    return {destroy(){editorFolds.delete(view.dom)}}
  }
}))
export function installChapterFolds(crepe){crepe.editor.use(visualPlugin)}

export function foldPreview(root){
  // Do not add controls to sanitized export or editor template previews.
  const children=[...root.children]
  const rows=children.map(el=>({level:/^H[1-6]$/.test(el.tagName)?Number(el.tagName[1]):0,anchor:el.classList.contains('note-stable-anchor')}))
  let scope=previewFolds.get(root),closed=scope?.closed??new Set()
  const sections=foldSections(rows),controls=new Map(),byKey=new Map()
  for(const i of sections.keys()){
    const el=children[i],key=el.dataset.noteHeading??el.id??i
    const stable=el.previousElementSibling?.classList.contains('note-stable-anchor')?el.previousElementSibling.id:null
    byKey.set(i,stable||key||i)
  }
  const known=new Set(byKey.values())
  closed=new Set([...closed].filter(key=>known.has(key)))
  function setVisibility(){
    scope.hidden=foldVisibility(sections,new Set([...byKey].flatMap(([i,key])=>closed.has(key)?[i]:[])))
    for(let i=0;i<children.length;i++)children[i].classList.toggle(hiddenClass,scope.hidden.has(i))
    for(const [i,control] of controls)control.update(closed.has(byKey.get(i)))
  }
  scope={children,closed,hidden:null,reveal(target){
    let block=target
    while(block&&block.parentElement!==root)block=block.parentElement
    const i=children.indexOf(block),keys=scope.hidden.get(i)
    if(!keys)return
    for(const value of keys)closed.delete(byKey.get(value))
    setVisibility()
  }}
  previewFolds.set(root,scope)
  for(const [i,key] of byKey){
    const control=makeButton(closed.has(key),()=>{
      if(closed.has(key))closed.delete(key);else closed.add(key)
      setVisibility()
    })
    controls.set(i,control);children[i].classList.add('chapter-fold-heading')
    children[i].setAttribute('aria-label',children[i].textContent||'未命名标题')
    children[i].prepend(control.button)
  }
  setVisibility()
}
export function unfoldChapterTarget(el){
  if(!(el instanceof Element))return
  const root=el.closest('.ProseMirror')
  if(root&&editorFolds.has(root)){
    const view=editorFolds.get(root),data=foldKey.getState(view.state)
    const block=el.closest('.chapter-fold-hidden')
    if(!block||!root.contains(block))return
    let pos
    try{pos=Math.max(0,view.posAtDOM(block,0)-1)}catch{return}
    const index=byPosition(data.geo.rows,pos)
    const hidden=data.visibility.get(index)
    if(hidden?.length)view.dispatch(view.state.tr.setMeta(foldKey,{reveal:hidden.map(i=>data.geo.rows[i].pos)}).setMeta('addToHistory',false))
    return
  }
  for(let ancestor=el;ancestor;ancestor=ancestor.parentElement){
    const preview=previewFolds.get(ancestor)
    if(preview){preview.reveal(el);return}
  }
}
