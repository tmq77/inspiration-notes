import {EditorView} from '@codemirror/view'
import {EditorSelection,Transaction} from '@codemirror/state'
import {isolateHistory} from '@codemirror/commands'
import {editorViewCtx} from '@milkdown/kit/core'
import {NodeSelection,TextSelection} from '@milkdown/kit/prose/state'
import {closeHistory} from '@milkdown/kit/prose/history'
import {toggleMark} from '@milkdown/kit/prose/commands'
import {codeBlockContext,focusEditor,linkSelection,tableMenuState} from './editor-actions.mjs'
import {editorContextRows,canHighlight,sourceHighlight,menuPosition} from './editor-context-model.mjs'
import {icon} from './icons.mjs'
import './editor-context.css'

const el=(tag,className,label)=>{
  const node=document.createElement(tag)
  if(className)node.className=className
  if(label)node.textContent=label
  return node
}
const pmView=record=>record.editor.editor.action(ctx=>ctx.get(editorViewCtx))
function codeOwner(pm,dom){
  let found=null
  pm.state.doc.descendants((node,pos)=>{
    if(found)return false
    if(node.type.name!=='code_block')return true
    const editor=pm.nodeDOM(pos)
    if(editor instanceof Element&&editor.contains(dom)&&!/^(?:plot|latex)$/i.test(node.attrs.language))found={node,pos}
    return false
  })
  return found
}
function surface(root,record,target){
  if(!record||!(target instanceof Element)||target.closest('input,textarea,select,button,[role="button"],#preview,.plot-card'))return null
  const editable=target.closest('.cm-content,.ProseMirror')
  if(!editable||!root.contains(editable)||editable.getAttribute('contenteditable')!=='true')return null
  if(record.kind==='split'){
    if(!record.editor.dom.contains(editable))return null
    return {kind:'cm',view:record.editor}
  }
  if(record.kind!=='visual')return null
  const pm=pmView(record)
  if(!pm.dom.contains(editable))return null
  if(editable.classList.contains('cm-content')){
    const view=EditorView.findFromDOM(editable)
    const code=view&&codeOwner(pm,editable)
    return code?{kind:'cm',view,pm,code}:null
  }
  return {kind:'pm',view:pm}
}
function moveCaret(target,x,y){
  const {view,kind}=target,s=view.state.selection
  if(kind==='cm'){
    if(!s.main.empty)return
    const pos=view.posAtCoords({x,y})
    if(pos!==null&&pos!==s.main.head)view.dispatch({selection:EditorSelection.cursor(pos)})
  }else{
    if(!s.empty&&!(s instanceof NodeSelection))return
    const coordinates=view.posAtCoords({left:x,top:y})
    if(coordinates&&coordinates.pos!==s.head){
      const near=TextSelection.near(view.state.doc.resolve(coordinates.pos))
      if(!near.eq(s))view.dispatch(view.state.tr.setSelection(near))
    }
  }
}
function snapshot(target){
  const {view,kind}=target
  const {doc,selection}=view.state
  const range=kind==='cm'?selection.main:selection
  const {from,to}=range
  const content=kind==='cm'?doc.sliceString(from,to):doc.textBetween(from,to,'\n\n','\uFFFC')
  return {range,doc,content,
    valid:()=>view.state.doc===doc&&view.state.selection.eq(selection),
    put(text){
      if(!this.valid())return false
      if(kind==='cm'){
        view.dispatch({changes:{from,to,insert:text},selection:{anchor:from+text.length},
          annotations:[isolateHistory.of('full'),Transaction.userEvent.of('input.paste')],scrollIntoView:true})
      }else{
        if(text){if(!view.pasteText(text))return false}
        else view.dispatch(closeHistory(view.state.tr.deleteSelection()).scrollIntoView())
      }
      return true
    }}
}
function highlightTarget(target,selection){
  const {view,kind}=target
  if(kind==='cm'){
    const change=sourceHighlight(selection.doc.toString(),selection.range.from,selection.range.to)
    return change&&(()=>{
      if(!selection.valid())return false
      const {from,to,insert,selectionFrom,selectionTo}=change
      view.dispatch({changes:{from,to,insert},selection:{anchor:selectionFrom,head:selectionTo},annotations:isolateHistory.of('full'),scrollIntoView:true})
      return true
    })
  }
  const mark=view.state.schema.marks.noteHighlight
  if(!mark||!canHighlight(selection.content)||!selection.range.$from.sameParent(selection.range.$to)||!selection.range.$from.parent.inlineContent)return null
  // The extension represents one bounded text run. Do not put it around
  // nested styled runs which cannot round-trip to the same Markdown.
  let compatible=true
  selection.doc.nodesBetween(selection.range.from,selection.range.to,node=>{
    if(node.isInline&&(!node.isText||node.marks.some(m=>m.type!==mark)))compatible=false
  })
  return compatible?()=>selection.valid()&&toggleMark(mark)(view.state,tr=>view.dispatch(closeHistory(tr).scrollIntoView())):null
}
function placeNestedCode(target){
  const {pm,code}=target
  if(!pm||!code)return
  if(pm.state.doc.nodeAt(code.pos)!==code.node)throw new Error('代码已变化，重新打开右键菜单再试。')
  const selected=NodeSelection.create(pm.state.doc,code.pos)
  if(!pm.state.selection.eq(selected))pm.dispatch(pm.state.tr.setSelection(selected))
}
export function mountEditorContext({root,current,blocked=()=>false,onOpen=()=>{},invoke,clipboard,onChange=()=>{},notify=()=>{}}){
  const menu=el('div','editor-context')
  menu.hidden=true
  menu.setAttribute('role','menu');menu.setAttribute('aria-label','正文编辑菜单')
  root.ownerDocument.body.append(menu)
  let active=null,serial=0
  const isOpen=()=>!menu.hidden
  function focus(target,record){
    if(target?.view?.dom?.isConnected)target.view.focus()
    else if(record&&record===current())focusEditor(record)
  }
  function close(focusBack=false){
    const old=active;active=null;menu.hidden=true
    if(focusBack&&old&&old.record===current())focus(old.target,old.record)
  }
  async function activate(ctx,id){
    if(active!==ctx||ctx.record!==current()||blocked())return close()
    close();focus(ctx.target,ctx.record)
    if(!ctx.selection.valid())return notify('选区已变化，重新打开右键菜单再试。')
    try{
      if(id==='highlight'){
        if(ctx.highlight?.())onChange(ctx.record)
        return
      }
      if(['cut','copy','paste'].includes(id)){
        if(id==='paste'){
          if(typeof clipboard?.read!=='function')return
          const text=await clipboard.read()
          if(typeof text==='string'&&text&&ctx.record===current()&&ctx.serial===serial&&!blocked()&&ctx.selection.put(text.replace(/\r\n?/g,'\n')))onChange(ctx.record)
        }else{
          if(typeof clipboard?.write!=='function'||!ctx.selection.content)return
          await clipboard.write(ctx.selection.content)
          if(id==='cut'&&ctx.record===current()&&ctx.serial===serial&&!blocked()&&ctx.selection.put(''))onChange(ctx.record)
        }
        return
      }
      if(id==='code-copy'||id==='code-language'||id==='code-lines')placeNestedCode(ctx.target)
      await invoke(id)
    }catch(error){notify(error?.message||'无法完成编辑操作。')}
  }
  function open(e,keyboard=false){
    const record=current()
    if(blocked())return
    const target=surface(root,record,e.target)
    if(!target)return
    e.preventDefault();e.stopPropagation()
    if(!keyboard)moveCaret(target,e.clientX,e.clientY)
    const selection=snapshot(target)
    const code=Boolean(target.code||codeBlockContext(record))
    const format=!code&&!(target.kind==='pm'&&selection.range instanceof NodeSelection)
    const highlight=format?highlightTarget(target,selection):null
    const groups=editorContextRows({selected:Boolean(selection.content),format,highlight:Boolean(highlight),
      code,table:format?tableMenuState(record):null,link:format&&Boolean(linkSelection(record)),richCopy:Boolean(clipboard?.rich)})
    onOpen()
    const ctx={record,target,selection,highlight,serial:++serial}
    active=ctx;menu.replaceChildren()
    const mac=/(?:Mac|iPhone|iPad)/.test(navigator.platform??'')
    for(const group of groups){
      const section=el('section','editor-context-group')
      section.setAttribute('role','group');section.setAttribute('aria-label',group.label)
      const title=el('div','editor-context-label',group.label);title.setAttribute('aria-hidden','true');section.append(title)
      for(const item of group.items){
        const b=el('button','editor-context-item');b.type='button';b.tabIndex=-1
        b.setAttribute('role','menuitem');b.append(icon(item.glyph),el('span','editor-context-caption',item.label))
        if(item.id==='paste')b.disabled=typeof clipboard?.read!=='function'
        if(['cut','copy'].includes(item.id))b.disabled=typeof clipboard?.write!=='function'
        if(item.key){
          const k=el('kbd','',mac?'⌘'+item.key:'Ctrl+'+item.key);k.setAttribute('aria-hidden','true');b.append(k)
        }
        b.onclick=()=>void activate(ctx,item.id)
        section.append(b)
      }
      menu.append(section)
    }
    menu.hidden=false;menu.scrollTop=0
    const rect=keyboard?(target.kind==='cm'?target.view.coordsAtPos(selection.range.head):target.view.coordsAtPos(selection.range.head??selection.range.to)):null
    const box=target.view.dom.getBoundingClientRect()
    const {left,top}=menuPosition(keyboard?(rect?.left??box.left):e.clientX,keyboard?(rect?.bottom??box.top)+4:e.clientY,menu.offsetWidth,menu.offsetHeight,innerWidth,innerHeight)
    menu.style.left=left+'px';menu.style.top=top+'px'
    ;(menu.querySelector('button:not(:disabled)')??menu).focus({preventScroll:true})
  }
  menu.tabIndex=-1
  // Chromium can move the cursor on right mouse down. Preserve any selected text,
  // then use editor coordinates after right click only for a collapsed caret.
  root.addEventListener('mousedown',e=>{if(e.button===2&&!blocked()&&surface(root,current(),e.target))e.preventDefault()},true)
  root.addEventListener('contextmenu',e=>open(e),true)
  root.addEventListener('keydown',e=>{
    if(!e.isComposing&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'))open(e,true)
  },true)
  document.addEventListener('pointerdown',e=>{if(isOpen()&&!menu.contains(e.target)){serial++;close()}},true)
  menu.addEventListener('focusout',e=>{if(isOpen()&&e.relatedTarget&&!menu.contains(e.relatedTarget))close()})
  menu.addEventListener('keydown',e=>{
    if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();close(true);return}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
    e.preventDefault()
    const rows=[...menu.querySelectorAll('button:not(:disabled)')]
    if(!rows.length)return
    const i=rows.indexOf(document.activeElement)
    rows[e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowUp'?-1:1)+rows.length)%rows.length]?.focus()
  })
  window.addEventListener('resize',()=>close())
  window.addEventListener('blur',()=>close())
  return {isOpen,close}
}
