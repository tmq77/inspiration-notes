import {EditorView} from '@codemirror/view'
import {editorViewCtx} from '@milkdown/kit/core'
import {TextSelection} from '@milkdown/kit/prose/state'
import {bookmarkAnchor,createBookmarkStore,rawOffsetForBlock,resolveBookmark,visualPositionForRaw,visualTextMap} from './in-note-bookmarks-model.mjs'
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

function capture({record,text}){
  if(record.kind==='split'){
    const raw=sourceText(record)
    return {doc:record.editor.state.doc,anchor:bookmarkAnchor(raw,record.editor.state.selection.main.head)}
  }
  if(record.kind==='visual'){
    return visual(record,view=>{
      const {doc,selection}=view.state,map=visualTextMap(doc),pos=selection.head
      const block=map.blocks.find(b=>b.from<=pos&&pos<=b.to)
      if(!block)return null
      const at=rawOffsetForBlock(text,block,pos)
      return {doc,anchor:bookmarkAnchor(map.text,block.offset+pos-block.from),raw:at===null?null:bookmarkAnchor(text,at)}
    })
  }
  return null
}

function target({record,text},mark){
  if(record.kind==='split'){
    const at=resolveBookmark(mark.kind==='split'?mark.anchor:mark.raw,sourceText(record))
    if(at!==null)return ()=>{
      record.editor.dispatch({selection:{anchor:at},effects:EditorView.scrollIntoView(at,{y:'center'})})
      record.editor.focus()
    }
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
      if(pos===null||!doc.resolve(pos).parent.inlineContent)return null
      return ()=>{
        // The chapter-fold plugin unfolds every ancestor hiding a selected position.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,pos)).setMeta('addToHistory',false).scrollIntoView())
        view.focus()
      }
    })
  }
  return null
}

export function mountInNoteBookmarks({storage,context,notify=()=>{},opener,switchMode}){
  const store=createBookmarkStore(storage),dialog=node('dialog','','in-note-bookmarks')
  dialog.id='note-bookmarks-dialog'
  dialog.setAttribute('aria-labelledby','in-note-bookmarks-title')
  const head=node('header','','in-note-bookmarks-head'),heading=node('h2','文内书签')
  heading.id='in-note-bookmarks-title'
  let snapshot=null,point=null,running=false
  head.append(heading,button('关闭',()=>dialog.close()))
  const subtitle=node('p','书签仅保存在本机，不会改动 Markdown。','in-note-bookmarks-hint')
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

  function show(message){status.textContent=message}
  function refresh(){
    const marks=store.list(snapshot.project,snapshot.file)
    empty.hidden=marks.length>0
    list.replaceChildren(...marks.map(mark=>{
      const row=node('li','','in-note-bookmarks-row'),name=node('span',mark.name,'in-note-bookmarks-name')
      const sample=node('small',((mark.anchor?.before??'').slice(-16)+(mark.anchor?.after??'').slice(0,22)).replace(/\s+/g,' ').trim(),'in-note-bookmarks-sample')
      name.title=mark.name
      const description=node('span','','in-note-bookmarks-description')
      description.append(name,sample)
      const jumpButton=button('跳转',()=>void jump(mark))
      jumpButton.setAttribute('aria-label','跳转到 '+mark.name)
      const removeButton=button('删除',()=>{
        try{
          store.remove(snapshot.project,snapshot.file,mark.id)
          refresh();show('已删除书签。');input.focus()
        }catch{show('无法更新本地书签。')}
      })
      removeButton.setAttribute('aria-label','删除 '+mark.name)
      row.append(description,jumpButton,removeButton)
      return row
    }))
  }
  async function jump(mark){
    if(running)return
    let current=context()
    if(!same(snapshot,current)||!current.record){show('笔记已切换，请重新打开书签。');return}
    const direct=target(current,mark)
    if(direct){dialog.close();direct();return}
    if(current.record.kind!==mark.kind&&switchMode){
      const scope=snapshot
      running=true;dialog.close()
      try{
        await switchMode(mark.kind)
        current=context()
        if(!same(scope,current)||!current.record)return
        const fallback=target(current,mark)
        if(fallback){fallback();return}
        if(opener?.isConnected)opener.focus()
        notify(current.record.kind!==mark.kind?'当前笔记无法切换到书签所在的编辑模式。':'书签附近的内容已变化或不再唯一，未跳转。')
      }catch{notify('无法跳转到此书签。')}
      finally{running=false}
      return
    }
    show(current.record.kind!==mark.kind?'请切换到保存书签时的编辑模式再试。':'书签附近的内容已变化或不再唯一，未跳转。')
  }

  form.onsubmit=event=>{
    event.preventDefault()
    if(!point||!snapshot)return
    const name=input.value.trim()
    if(!name){show('请输入书签名称。');input.focus();return}
    const current=context()
    const doc=current.record?.kind==='visual'?visual(current.record,view=>view.state.doc):current.record?.editor.state.doc
    if(!same(snapshot,current)||snapshot.record!==current.record||doc!==point.doc){
      show('编辑位置已变化，请关闭后重新打开书签。');return
    }
    try{
      store.add(snapshot.project,snapshot.file,name,snapshot.record.kind,point.anchor,point.raw)
      input.value='';refresh();show('已添加书签。')
    }catch(error){show(error.message==='这篇笔记最多保留 100 个书签。'?error.message:'无法保存本地书签，可能是存储空间不足。')}
  }

  function open(add=false){
    if(running)return
    if(dialog.open){if(add)input.focus();return}
    snapshot=context()
    if(!snapshot?.record||!snapshot.project||!snapshot.file){notify('请先打开一篇笔记。');return}
    point=capture(snapshot)
    input.value='';input.disabled=!point;addButton.disabled=!point
    show(point?'':'请把光标放在正文文字中再添加书签。')
    refresh()
    dialog.showModal()
    if(point)input.focus()
  }
  return {
    open:()=>open(),add:()=>open(true),isOpen:()=>dialog.open,
    remap(project,old,next){try{store.remap(project,old,next)}catch{notify('文件位置已调整，但未能更新本地书签。')}}
  }
}
