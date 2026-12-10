import MarkdownIt from 'markdown-it'
import {isolateHistory} from '@codemirror/commands'
import {editorViewCtx,remarkStringifyOptionsCtx} from '@milkdown/kit/core'
import {closeHistory} from '@milkdown/kit/prose/history'
import {$markSchema,$remark} from '@milkdown/kit/utils'
import {inkKinds,inkColors,inkAttributes,inkMarkdown,markdownInlineInk,remarkInkTree,sourceInkChange,sourceFormatChange,underlineMarkdown,validInk} from './inline-ink-model.mjs'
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
const underlineMark=$markSchema('noteUnderline',()=>({
  inclusive:false,excludes:'noteUnderline noteInk inlineCode',
  parseDOM:[{tag:'u:not([style])'}],
  toDOM:()=>['u',0],
  parseMarkdown:{match:n=>n.type==='noteUnderline',runner:(state,node,type)=>state.openMark(type).next(node.children).closeMark(type)},
  toMarkdown:{match:mark=>mark.type.name==='noteUnderline',runner:(state,mark)=>{state.withMark(mark,'noteUnderline')}}
}))
const remarkInk=$remark('inspirationRemarkInk',()=>()=>remarkInkTree)
const plainChildren=node=>node.children?.every(child=>child.type==='text')?node.children.map(child=>child.value).join(''):null
export function installInlineInk(editor){
  editor.editor.config(ctx=>ctx.update(remarkStringifyOptionsCtx,opts=>({...opts,handlers:{...opts.handlers,
    noteInk:(node,_parent,state,info)=>inkMarkdown(plainChildren(node),node)??state.containerPhrasing(node,info),
    noteUnderline:(node,_parent,state,info)=>underlineMarkdown(plainChildren(node))??state.containerPhrasing(node,info)
  }}))).use(remarkInk).use(inkMark).use(underlineMark)
}

const sourceMd=new MarkdownIt({html:false}).use(markdownInlineExtensions).use(markdownInlineInk)
const formats=Object.freeze([
  ['bold','加粗','B','strong','**'],
  ['italic','斜体','I','emphasis','*'],
  ['underline','下划线','U','noteUnderline','<u>','</u>'],
  ['strike','删除线','S','strike_through','~~']
])
function visualSelection(record){
  const view=record.editor.editor.action(ctx=>ctx.get(editorViewCtx))
  const {selection,doc,schema}=view.state,{from,to,$from,$to}=selection,type=schema.marks.noteInk
  if(!view.editable||!type||selection.empty||!$from.sameParent($to)||!$from.parent.isTextblock||$from.parent.type.spec.code)return null
  const text=doc.textBetween(from,to,'\n','\uFFFC')
  if(!text.trim()||text.length>2000||text.includes('\uFFFC'))return null
  const active=new Map(formats.map(([kind])=>[kind,true]))
  let inkCompatible=Boolean(inkMarkdown(text,{kind:'circle',color:'blue'})),hasInk=false,formatCompatible=true,underlineCompatible=Boolean(underlineMarkdown(text)),hasText=false
  const allowed=new Set(formats.map(([, , ,mark])=>mark))
  doc.nodesBetween(from,to,node=>{
    if(node.isInline&&!node.isText){formatCompatible=false;inkCompatible=false;return}
    if(!node.isText)return
    hasText=true
    for(const [kind,,,mark] of formats){
      if(!schema.marks[mark]?.isInSet(node.marks))active.set(kind,false)
    }
    if(node.marks.some(m=>m.type!==type))inkCompatible=false
    if(node.marks.some(m=>!allowed.has(m.type.name)))underlineCompatible=false
    hasInk||=Boolean(type.isInSet(node.marks))
    if(node.marks.some(m=>m.type===type||m.type.name==='inlineCode'))formatCompatible=false
  })
  if(!hasText)return null
  return {from,to,doc,view,hasInk,inkCompatible,active,
    canFormat:kind=>formatCompatible&&(kind!=='underline'||underlineCompatible),
    valid:()=>view.state.doc===doc&&view.state.selection.eq(selection),
    apply(attrs){
      if(!this.valid()||!inkCompatible||attrs&&!validInk(attrs))return false
      const tr=closeHistory(view.state.tr).removeMark(from,to,type)
      if(attrs)tr.addMark(from,to,type.create(attrs))
      if(tr.docChanged)view.dispatch(tr)
      return true
    },
    format(kind,mark){
      if(!this.valid()||!this.canFormat(kind)||!schema.marks[mark])return false
      const markType=schema.marks[mark],tr=closeHistory(view.state.tr).removeMark(from,to,markType)
      if(!active.get(kind))tr.addMark(from,to,markType.create())
      if(tr.docChanged)view.dispatch(tr)
      return tr.docChanged
    },coords:()=>[view.coordsAtPos(from),view.coordsAtPos(to)]}
}
function splitSelection(record,md){
  const view=record.editor,{doc,selection:{main:s}}=view.state
  if(s.empty||view.state.readOnly||doc.length>240000||s.to-s.from>500||doc.lineAt(s.from).number!==doc.lineAt(s.to).number)return null
  const {from,to}=s,text=doc.sliceString(from,to)
  if(!text.trim())return null
  const line=doc.lineAt(from),hasInk=line.text.includes('<mark data-note-ink='),active=new Map()
  for(const [kind,,,,prefix,other] of formats){
    const suffix=other??prefix
    const pairs=[[prefix,suffix]]
    if(kind==='bold')pairs.push(['__','__'])
    if(kind==='italic')pairs.push(['_','_'])
    active.set(kind,pairs.some(([left,right])=>(text.startsWith(left)&&text.endsWith(right)&&text.length>left.length+right.length)||
      (doc.sliceString(Math.max(0,from-left.length),from)===left&&doc.sliceString(to,Math.min(doc.length,to+right.length))===right)))
  }
  function dispatch(change,event){
    if(!change)return false
    view.dispatch({changes:change,selection:{anchor:change.from+change.insert.length},
      annotations:isolateHistory.of('full'),userEvent:event})
    return true
  }
  return {from,to,doc,view,hasInk,inkCompatible:Boolean(inkMarkdown(text,{kind:'circle',color:'blue'})),
    active,canFormat:()=>true,
    valid:()=>view.state.doc===doc&&view.state.selection.main.eq(s),
    apply(attrs){return this.valid()&&dispatch(sourceInkChange(md,doc.toString(),from,to,attrs),'input.ink')},
    format(kind){return this.valid()&&dispatch(sourceFormatChange(md,doc.toString(),from,to,kind),'input.format')},
    coords:()=>[view.coordsAtPos(from),view.coordsAtPos(to)]}
}
function el(name,attrs={},label=''){
  const n=document.createElement(name)
  for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value)
  if(label)n.textContent=label
  return n
}
export function mountInlineInk({root,current,blocked=()=>false,onChange=()=>{},notify=()=>{},onLink,md=sourceMd}){
  const toolbar=el('div',{class:'inline-ink-toolbar',popover:'manual',role:'toolbar','aria-label':'选区工具栏'})
  const line=el('div',{class:'inline-ink-formats'})
  const palette=el('button',{type:'button','aria-label':'颜色与手绘标注','aria-expanded':'false','aria-controls':'inline-ink-palette',class:'inline-ink-palette-trigger',title:'颜色与手绘标注'},'A⌄')
  const panel=el('div',{class:'inline-ink-palette',id:'inline-ink-palette',hidden:''})
  const heading=el('span',{class:'inline-ink-caption'},'手绘标注')
  const kinds=el('div',{class:'inline-ink-options',role:'group','aria-label':'笔触'})
  const colors=el('div',{class:'inline-ink-swatches',role:'group','aria-label':'颜色'})
  const remove=el('button',{type:'button',class:'inline-ink-remove'},'移除')
  panel.append(heading,kinds,colors,remove)
  toolbar.append(line,panel);root.ownerDocument.body.append(toolbar)
  const state={record:null,selection:null,color:'amber',hidden:null}
  const swatches=new Map()
  let frame=0,dragging=false
  const shown=()=>toolbar.matches(':popover-open')
  function close(dismiss=false){
    if(dismiss&&state.selection)state.hidden=state.selection
    if(shown())toolbar.hidePopover()
    setPanel(false)
    state.selection=null;state.record=null
  }
  function actions(){return [...toolbar.querySelectorAll('button:not(:disabled)')].filter(b=>!b.closest('[hidden]'))}
  function setPanel(open){
    panel.hidden=!open
    palette.setAttribute('aria-expanded',String(open))
  }
  function picked(){
    return state.selection&&state.record===current()&&!blocked()&&state.selection.valid()?state.selection:null
  }
  const buttons=new Map()
  for(const [kind,label,glyph,mark] of formats){
    const button=el('button',{type:'button',class:'inline-ink-format','data-selection-format':kind,'aria-label':label,title:label},glyph)
    button.onclick=()=>{
      const pick=picked()
      if(!pick)return close()
      if(!pick.format(kind,mark)){notify('此选区不能安全应用格式。');return close(true)}
      if(state.record.kind==='visual'){
        pick.view.focus();onChange();refresh()
      }else{
        close(true);pick.view.focus();onChange()
      }
    }
    buttons.set(kind,button);line.append(button)
  }
  if(onLink){
    const link=el('button',{type:'button',class:'inline-ink-format','aria-label':'链接',title:'插入或编辑链接'},'↗')
    link.onclick=()=>{
      const pick=picked()
      if(!pick)return close()
      close(true);pick.view.focus();void onLink()
    }
    line.append(link)
  }
  palette.onclick=()=>{
    const pick=picked()
    if(!pick)return close()
    setPanel(panel.hidden);place(pick)
  }
  line.append(palette)

  function commit(kind){
    const pick=picked()
    if(!pick)return close()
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
      if(!panel.hidden){setPanel(false);if(state.selection)place(state.selection);palette.focus();return}
      const view=state.selection?.view
      close(true);view?.focus();return
    }
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    const buttons=actions(),active=buttons.indexOf(document.activeElement)
    e.preventDefault()
    buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(active+buttons.length+(e.key==='ArrowLeft'?-1:1))%buttons.length]?.focus()
  })
  function place(selection){
    const [start,last]=selection.coords()
    if(!start||!last){close();return false}
    const pane=selection.view.dom.closest('.pane')?.getBoundingClientRect()
    if(pane&&(last.bottom<pane.top||start.top>pane.bottom)){close();return false}
    const right=Math.max(start.right,last.right)+14
    const beside=Math.abs(start.top-last.top)<3&&right+toolbar.offsetWidth+8<=Math.min(innerWidth,pane?.right??innerWidth)
    const left=beside?right:Math.max(8,Math.min(start.left,innerWidth-toolbar.offsetWidth-8))
    const top=beside?Math.min(start.top-4,innerHeight-toolbar.offsetHeight-8):
      start.top-toolbar.offsetHeight-7>=8?start.top-toolbar.offsetHeight-7:Math.min(last.bottom+7,innerHeight-toolbar.offsetHeight-8)
    toolbar.style.left=left+'px';toolbar.style.top=Math.max(8,top)+'px'
    return true
  }
  function refresh(focus=false){
    if(blocked()||dragging)return close()
    const record=current()
    if(!record)return close()
    const active=root.ownerDocument.activeElement
    if(!root.contains(active)&&!toolbar.contains(active))return close()
    if(toolbar.contains(active)&&shown()&&!focus){
      if(state.record!==record||!state.selection?.valid())return close()
      place(state.selection);return
    }
    const selection=record.kind==='split'?splitSelection(record,md):record.kind==='visual'?visualSelection(record):null
    if(!selection||!selection.view.dom.contains(active)&&!toolbar.contains(active)||!focus&&state.hidden?.doc===selection.doc&&state.hidden.from===selection.from&&state.hidden.to===selection.to)return close()
    if(state.record!==record||state.selection?.from!==selection.from||state.selection?.to!==selection.to)setPanel(false)
    state.record=record;state.selection=selection
    for(const [kind,button] of buttons){
      button.disabled=!selection.canFormat(kind)
      button.setAttribute('aria-pressed',String(Boolean(selection.active.get(kind))))
    }
    for(const b of kinds.querySelectorAll('button'))b.disabled=!selection.inkCompatible
    remove.disabled=!selection.hasInk||!selection.inkCompatible
    palette.disabled=!selection.inkCompatible
    if(!shown())toolbar.showPopover()
    if(place(selection)&&focus)actions()[0]?.focus({preventScroll:true})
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
      e.preventDefault();e.stopImmediatePropagation()
      if(!panel.hidden){setPanel(false);if(state.selection)place(state.selection)}else close(true)
    }
  },true)
  return {close}
}
