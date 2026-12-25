import {EditorView} from '@codemirror/view'
import {foldedRanges,unfoldEffect} from '@codemirror/language'
import {editorViewCtx} from '@milkdown/kit/core'
import {TextSelection} from '@milkdown/kit/prose/state'
import {codeOwner} from './editor-actions.mjs'
import {bookmarkAnchor,createPortableBookmarkAccess,rawOffsetForBlock,resolveBookmark,visualPositionForRaw,visualTextMap} from './in-note-bookmarks-model.mjs'
import './in-note-bookmarks.css'

const node=(tag,text='',className='')=>{
  const el=document.createElement(tag)
  el.textContent=text
  if(className)el.className=className
  return el
}
const button=(text,click,className='btn')=>{
  const el=node('button',text,className)
  el.type='button';el.onclick=click
  return el
}
function sourceText(record){return record.editor.state.doc.toString()}
function visual(record,fn){return record.editor.editor.action(ctx=>fn(ctx.get(editorViewCtx)))}

function capture({record,text},point){
  const coords=point?.coords,line=point?.line
  if(point&&point.record!==record)return null
  // A CodeMirror line can be recycled or detached by viewport virtualization.
  const cm=line?.isConnected&&EditorView.findFromDOM(line)
  if(line&&!cm)return null
  const lineStart=cm?cm.state.doc.lineAt(cm.posAtDOM(line,0)).from:null
  if(record.kind==='split'){
    const raw=sourceText(record)
    const editor=record.editor,doc=editor.state.doc
    if(point&&cm!==editor)return null
    return {doc,anchor:bookmarkAnchor(raw,lineStart??editor.state.selection.main.head)}
  }
  if(record.kind==='visual'){
    return visual(record,view=>{
      const {doc,selection}=view.state,map=visualTextMap(doc)
      const element=point?.rowAnchor
      if(element&&(!element.isConnected||!view.dom.contains(element)))return null
      // ProseMirror only sees the outer node. Use the embedded editor's line
      // offset, including indentation, relative to this exact code block.
      const owner=cm&&codeOwner(view,line)
      if(cm&&(!owner||owner.node.textContent!==cm.state.doc.toString()))return null
      const pos=owner?owner.pos+1+lineStart:element?view.posAtDOM(element,0):coords?view.posAtCoords(coords)?.pos:selection.head
      const block=map.blocks.find(b=>b.from<=pos&&pos<=b.to)
      if(!block)return null
      const target=coords&&!owner?block.from:pos
      const at=rawOffsetForBlock(text,block,target)
      return {doc,anchor:bookmarkAnchor(map.text,block.offset+target-block.from),raw:at===null?null:bookmarkAnchor(text,at)}
    })
  }
  return null
}

function revealCode(editor,at){
  const effects=[]
  foldedRanges(editor.state).between(at,at,(from,to)=>effects.push(unfoldEffect.of({from,to})))
  effects.push(EditorView.scrollIntoView(at,{y:'center'}))
  editor.dispatch({selection:{anchor:at},effects})
  editor.focus()
}
function target({record,text},mark){
  if(record.kind==='split'){
    const at=resolveBookmark(mark.kind==='split'?mark.anchor:mark.raw,sourceText(record))
    if(at!==null)return ()=>revealCode(record.editor,at)
  }else if(record.kind==='visual'){
    return visual(record,view=>{
      const {doc}=view.state,map=visualTextMap(doc)
      let pos=null
      if(mark.kind==='visual'){
        const at=resolveBookmark(mark.anchor,map.text)
        if(at!==null){
          const block=map.blocks.find(b=>b.offset<=at&&at<=b.offset+b.text.length)
          if(block)pos=block.from+at-block.offset
        }
      }else{
        const at=resolveBookmark(mark.anchor,text)
        if(at!==null)pos=visualPositionForRaw(text,at,map)
      }
      const resolved=pos===null?null:doc.resolve(pos)
      if(!resolved?.parent.inlineContent)return null
      return ()=>{
        // The chapter-fold plugin unfolds every ancestor hiding a selected position.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,pos)).setMeta('addToHistory',false).scrollIntoView())
        view.focus()
        // The outer scroll targets the whole fence. Reveal the exact line in
        // CodeMirror once Milkdown has mounted it and opened any folded chapter.
        if(resolved.parent.type.name==='code_block'){
          const content=view.nodeDOM(resolved.before())?.querySelector('.cm-content')
          const cm=content&&EditorView.findFromDOM(content)
          if(cm&&cm.state.doc.length===resolved.parent.content.size)revealCode(cm,resolved.parentOffset)
        }
      }
    })
  }
  return null
}

export function mountInNoteBookmarks({storage,api,editorRoot,blocked=()=>false,context,notify=()=>{},opener,switchMode}){
  const store=createPortableBookmarkAccess(storage,api),dialog=node('dialog','','in-note-bookmarks')
  dialog.id='note-bookmarks-dialog'
  dialog.setAttribute('aria-labelledby','in-note-bookmarks-title')
  const head=node('header','','in-note-bookmarks-head'),heading=node('h2','文内书签')
  heading.id='in-note-bookmarks-title'
  let snapshot=null,point=null,running=false,dialogData=null,readScope=null,railMarks=[],activeId=null,readId=0,writePending=false
  head.append(heading,button('关闭',()=>dialog.close()))
  const subtitle=node('p','书签随项目保存，不改动 Markdown。','in-note-bookmarks-hint')
  const form=node('form','','in-note-bookmarks-form'),input=node('input')
  input.type='text';input.maxLength=60;input.placeholder='例如：下次从这里继续'
  input.setAttribute('aria-label','书签名称')
  const addButton=node('button','添加书签','btn primary')
  addButton.type='submit'
  form.append(input,addButton)
  const status=node('p','','in-note-bookmarks-status')
  status.setAttribute('role','status')
  const list=node('ul','','in-note-bookmarks-list')
  list.setAttribute('aria-label','本篇笔记的书签')
  const empty=node('p','还没有书签。把光标放到要记住的位置，就能添加。','in-note-bookmarks-hint')
  dialog.append(head,subtitle,form,status,empty,list)
  document.body.append(dialog)
  dialog.addEventListener('close',()=>{if(document.activeElement===document.body)opener?.focus()})
  const same=(a,b)=>a?.project===b?.project&&a?.file===b?.file

  const rail=node('nav','','note-bookmark-edge')
  rail.hidden=true
  rail.setAttribute('aria-label','页边书签')
  const edgeButton=(title,svg,onclick)=>{
    const b=button('',onclick,'note-bookmark-edge-button')
    b.title=title;b.setAttribute('aria-label',title)
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg')
    icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true')
    const line=document.createElementNS(icon.namespaceURI,'path')
    line.setAttribute('d',svg);icon.append(line);b.append(icon)
    return b
  }
  const listOnEdge=node('div','','note-bookmark-edge-list')
  const previous=edgeButton('上一个书签','m6 14 6-6 6 6',()=>void move(-1))
  const next=edgeButton('下一个书签','m6 10 6 6 6-6',()=>void move(1))
  rail.append(previous,listOnEdge,next)
  editorRoot?.parentElement?.append(rail)
  const quick=edgeButton('添加页边书签','M6 4h12v16l-6-4-6 4z M9 9h6 M12 6v6',()=>void addAt(hoverTarget))
  quick.classList.add('note-bookmark-quick');quick.hidden=true
  quick.onpointerdown=event=>event.preventDefault()
  const stageElement=editorRoot?.parentElement
  stageElement?.append(quick)
  let hoverTarget=null
  function hideQuick(){
    quick.hidden=true;hoverTarget=null
  }
  // A table cell is not a right page edge. Keep one anchor for the row, and
  // keep the button reachable across the whitespace between text and the margin.
  if(editorRoot&&typeof ResizeObserver==='function')new ResizeObserver(hideQuick).observe(editorRoot)
  stageElement?.addEventListener('pointermove',event=>{
    const {clientX:x,clientY:y,target}=event,current=context()
    if(quick.contains(target))return
    if(!current?.record||current.record.manual||blocked()||event.pointerType==='touch'){
      hideQuick();return
    }
    const row=target.closest?.('.ProseMirror tr')
    const block=target.closest?.('.ProseMirror p,.cm-line')
    const region=row||block
    if(!region||!editorRoot.contains(region)){
      const bounds=hoverTarget?.record===current.record&&hoverTarget.bounds
      if(!bounds||x<bounds.left||x>bounds.right||y<bounds.top||y>bounds.bottom)hideQuick()
      return
    }
    const pane=region.closest('.pane')
    if(!pane){hideQuick();return}
    const box=region.getBoundingClientRect(),clip=pane.getBoundingClientRect(),stage=stageElement.getBoundingClientRect()
    if(box.width<12||box.height<10){hideQuick();return}
    const rowCell=row&&(Array.from(row.cells).find(cell=>cell.textContent.trim())||row.cells[0])
    const rowAnchor=rowCell&&(rowCell.querySelector('p')||rowCell)
    if(row&&!rowAnchor){hideQuick();return}
    const width=28
    const left=Math.max(clip.left+4,Math.min(clip.left+pane.clientWidth-width-4,box.right+4))
    const top=Math.max(clip.top+4,Math.min(clip.bottom-width-4,row?(box.top+box.bottom-width)/2:box.top-4))
    hoverTarget={record:current.record,rowAnchor,line:region.matches('.cm-line')?region:null,
      coords:{left:Math.max(box.left+2,Math.min(x,box.right-2)),top:y},
      bounds:{left:box.left,right:left+width,top:Math.min(box.top,top),bottom:Math.max(box.bottom,top+width)}}
    quick.style.left=left-stage.left-stageElement.clientLeft+'px'
    quick.style.top=top-stage.top-stageElement.clientTop+'px'
    quick.hidden=false
  })
  stageElement?.addEventListener('pointerleave',hideQuick)
  editorRoot?.addEventListener('scroll',hideQuick,true)
  window.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.repeat||event.isComposing||!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey||blocked())return
    const current=context()
    if(!current?.record||!editorRoot?.contains(document.activeElement)&&!rail.contains(document.activeElement))return
    if(event.code==='PageUp'||event.code==='PageDown'){
      if(!railMarks.length)return
      event.preventDefault();void move(event.code==='PageUp'?-1:1)
    }else if(event.code==='KeyD'){
      event.preventDefault();void addAt(null)
    }
  })
  async function addAt(point){
    if(writePending||blocked()||dialog.open)return
    const current=context()
    if(!current?.record||!current.file)return
    writePending=true
    try{
      const captured=capture(current,point)
      if(!captured?.anchor){notify('无法定位书签，请重新指向正文或代码行。');return}
      const name=(captured.anchor.after.split(/\r?\n/,1)[0].trim()||captured.anchor.before.trim().split(/\r?\n/).at(-1)||'书签').slice(0,60)
      const data=await store.load(current.project,current.file)
      const latest=context()
      const doc=latest.record?.kind==='visual'?visual(latest.record,view=>view.state.doc):latest.record?.editor.state.doc
      if(!same(current,latest))return
      if(latest.record!==current.record||doc!==captured.doc||blocked()){notify('编辑位置已变化，请重新添加书签。');return}
      if(data.marks.length>=100)throw new Error('这篇笔记最多保留 100 个书签。')
      const mark={id:crypto.randomUUID(),name,kind:current.record.kind,anchor:captured.anchor,raw:captured.raw}
      if(data.marks.some(other=>other.kind===mark.kind&&other.anchor.at===mark.anchor.at&&other.anchor.stamp===mark.anchor.stamp)){
        notify('这里已有书签。');return
      }
      const saved=await store.save(current.project,current.file,data.version,[...data.marks,mark])
      if(same(current,context())){
        ++readId;readScope=current;activeId=mark.id;paintEdge(saved.marks);notify('已添加页边书签。')
      }
    }catch(error){if(same(current,context()))notify(error.message||'无法保存书签。')}
    finally{writePending=false}
  }

  function position(mark){
    const anchor=mark.kind==='visual'?(mark.raw??mark.anchor):mark.anchor
    const size=Number(anchor?.stamp?.split(':',1)[0])
    return size>0?anchor.at/size:0
  }
  function paintEdge(marks){
    railMarks=marks.slice().sort((a,b)=>position(a)-position(b))
    if(!railMarks.some(m=>m.id===activeId))activeId=null
    rail.hidden=!railMarks.length
    listOnEdge.replaceChildren(...railMarks.map(mark=>{
      const tab=edgeButton('跳转到 '+mark.name,'M6 4h12v16l-6-4-6 4z',()=>void fromEdge(mark))
      if(mark.id===activeId)tab.setAttribute('aria-current','location')
      return tab
    }))
  }
  async function fromEdge(mark){
    if(blocked()||running||dialog.open)return
    await jump(mark,readScope,false)
  }
  async function move(step){
    if(!railMarks.length)return
    const index=railMarks.findIndex(m=>m.id===activeId)
    const to=index<0?(step>0?0:railMarks.length-1):(index+step+railMarks.length)%railMarks.length
    await fromEdge(railMarks[to])
  }
  function refreshEdge(force=false){
    const current=context(),valid=current?.record&&current.project&&current.file
    if(!valid){
      hideQuick()
      if(readScope){readScope=null;readId++;paintEdge([])}
      return
    }
    if(!force&&same(readScope,current))return
    hideQuick();activeId=null;readScope=current
    const ticket=++readId
    paintEdge([])
    void store.load(current.project,current.file).then(result=>{
      if(ticket===readId&&same(current,context()))paintEdge(result.marks)
    }).catch(()=>{}) // The dialog offers the read error and a retry.
  }
  function show(message){status.textContent=message}
  function refresh(marks){
    empty.hidden=marks.length>0
    list.replaceChildren(...marks.map(mark=>{
      const row=node('li','','in-note-bookmarks-row'),name=node('span',mark.name,'in-note-bookmarks-name')
      const sample=node('small',((mark.anchor?.before??'').slice(-16)+(mark.anchor?.after??'').slice(0,22)).replace(/\s+/g,' ').trim(),'in-note-bookmarks-sample')
      name.title=mark.name
      const description=node('span','','in-note-bookmarks-description')
      description.append(name,sample)
      const jumpButton=button('跳转',()=>void jump(mark))
      jumpButton.setAttribute('aria-label','跳转到 '+mark.name)
      const removeButton=button('删除',()=>void change(marks.filter(m=>m.id!==mark.id),'已删除书签。'))
      removeButton.setAttribute('aria-label','删除 '+mark.name)
      row.append(description,jumpButton,removeButton)
      return row
    }))
  }
  async function jump(mark,scope=snapshot,fromDialog=true){
    if(running)return false
    const report=message=>dialog.open&&fromDialog?show(message):notify(message)
    let current=context()
    if(!same(scope,current)||!current.record){report('笔记已切换，请重新打开书签。');return false}
    const direct=target(current,mark)
    if(direct){
      if(dialog.open)dialog.close()
      direct();activeId=mark.id;paintEdge(railMarks)
      return true
    }
    if(current.record.kind!==mark.kind&&switchMode){
      running=true
      if(dialog.open)dialog.close()
      try{
        await switchMode(mark.kind)
        current=context()
        if(!same(scope,current)||!current.record)return false
        const fallback=target(current,mark)
        if(fallback){
          fallback();activeId=mark.id;paintEdge(railMarks)
          return true
        }
        if(opener?.isConnected)opener.focus()
        report(current.record.kind!==mark.kind?'当前笔记无法切换到书签所在的编辑模式。':'书签附近的内容已变化或不再唯一，未跳转。')
      }catch{report('无法跳转到此书签。')}
      finally{running=false}
      return false
    }
    report(current.record.kind!==mark.kind?'请切换到保存书签时的编辑模式再试。':'书签附近的内容已变化或不再唯一，未跳转。')
    return false
  }

  async function change(marks,message,clear=false){
    if(!dialogData||writePending)return
    const current=snapshot
    if(!same(current,context())){show('笔记已切换，请重新打开书签。');return}
    writePending=true
    addButton.disabled=true
    try{
      const saved=await store.save(current.project,current.file,dialogData.version,marks)
      if(same(current,context())){
        // Invalidate any older page-edge read before showing the confirmed edit.
        ++readId;readScope=current;paintEdge(saved.marks)
      }
      if(dialog.open&&current===snapshot){
        dialogData=saved
        if(clear)input.value=''
        refresh(saved.marks);show(message)
        if(!input.disabled)input.focus()
      }
    }catch(error){
      if(dialog.open&&snapshot===current){
        if(['CONFLICT','EEXIST','ENOENT'].includes(error.code)){
          dialogData=null;refresh([]);input.disabled=true
        }
        show(error.message||'无法保存书签。')
      }
    }finally{
      writePending=false
      addButton.disabled=!point||!dialogData
    }
  }

  form.onsubmit=event=>{
    event.preventDefault()
    if(!point||!snapshot||!dialogData||writePending)return
    const name=input.value.trim()
    if(!name){show('请输入书签名称。');input.focus();return}
    const current=context()
    const doc=current.record?.kind==='visual'?visual(current.record,view=>view.state.doc):current.record?.editor.state.doc
    if(!same(snapshot,current)||snapshot.record!==current.record||doc!==point.doc){
      show('编辑位置已变化，请关闭后重新打开书签。');return
    }
    if(dialogData.marks.length>=100){show('这篇笔记最多保留 100 个书签。');return}
    void change([...dialogData.marks,{id:crypto.randomUUID(),name,kind:current.record.kind,anchor:point.anchor,raw:point.raw}],'已添加书签。',true)
  }

  async function open(add=false){
    if(running||writePending)return
    if(dialog.open){if(add)input.focus();return}
    const opening=context()
    if(!opening?.record||!opening.project||!opening.file){notify('请先打开一篇笔记。');return}
    snapshot=opening
    point=capture(snapshot)
    dialogData=null;input.value='';input.disabled=true;addButton.disabled=true
    empty.hidden=true;list.replaceChildren()
    show('正在读取书签…')
    dialog.showModal()
    try{
      const loaded=await store.load(opening.project,opening.file)
      if(!dialog.open||snapshot!==opening||!same(opening,context()))return
      dialogData=loaded;refresh(loaded.marks)
      if(same(readScope,opening))paintEdge(loaded.marks)
      input.disabled=!point;addButton.disabled=!point
      show(point?'':'请把光标放在正文文字中再添加书签。')
      if(point)input.focus()
    }catch(e){
      if(dialog.open&&snapshot===opening)show(e.message||'无法读取书签，请关闭面板后重试。')
    }
  }
  return {
    open:()=>void open(),add:()=>void open(true),isOpen:()=>dialog.open,working:()=>writePending||running,
    refresh:refreshEdge,ensurePortable:store.ensurePortable,
    remap(project,old,next){try{store.remap(project,old,next)}catch{notify('文件位置已调整，但未能更新旧书签。')}}
  }
}
