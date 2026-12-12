import {captureSelection} from './extract-note.mjs'
import {prepareAppend} from './append-note-model.mjs'
import {rankNotes} from './note-navigation.mjs'
import {focusEditor} from './editor-actions.mjs'
import './append-note.css'

const make=(type,text)=>{const el=document.createElement(type);if(text)el.textContent=text;return el}
export function mountAppendNote({api,context,sync,isDirty,onSaved,notify}){
  const dlg=make('dialog');dlg.className='extract-note-dialog append-note-dialog'
  const heading=make('h2','追加到笔记');heading.id='append-note-title'
  dlg.setAttribute('aria-labelledby',heading.id)
  const hint=make('p','选中内容会带着来源链接追加到目标笔记末尾；原文不删除，也不会切换当前笔记。')
  const label=make('label','搜索目标笔记')
  const search=make('input');search.type='search';search.maxLength=140;label.append(search)
  const rows=make('div');rows.className='append-note-list';rows.setAttribute('role','group');rows.setAttribute('aria-label','目标笔记')
  const status=make('p');status.setAttribute('role','status');status.className='extract-note-status'
  const actions=make('div');actions.className='actions'
  const cancel=make('button','取消'),apply=make('button','追加');cancel.className='btn';apply.className='btn solid';actions.append(cancel,apply)
  dlg.append(heading,hint,label,rows,status,actions);document.body.append(dlg)
  let active=null,writing=false
  const rm=()=>{rows.replaceChildren();search.value='';status.textContent=''}
  function controls(){
    search.disabled=cancel.disabled=writing
    apply.disabled=writing||!active?.target
    dlg.setAttribute('aria-busy',String(writing))
    for(const b of rows.querySelectorAll('button'))b.disabled=writing
  }
  function still(ref){const now=context();return active===ref&&ref.project===now.project&&ref.file===now.file&&ref.draft===now.draft&&ref.record===now.record&&ref.scope.current()}
  function paint(){
    if(!active)return
    const matches=rankNotes(active.paths,search.value).slice(0,60)
    rows.replaceChildren(...matches.map(row=>{
      const file=typeof row==='string'?row:row.rel
      const b=make('button',file);b.type='button';b.className='btn'
      b.setAttribute('aria-pressed',String(file===active.target))
      b.onclick=()=>{
        active.target=file
        status.textContent='追加到：'+file
        for(const x of rows.querySelectorAll('button'))x.setAttribute('aria-pressed',String(x===b))
        controls()
      }
      return b
    }))
    if(!matches.length)rows.append(make('small','没有匹配的笔记'))
    controls()
  }
  function assertReady(ref,file){
    if(!still(ref))throw new Error('原笔记已改变，请重新选择正文。')
    if(isDirty(ref.project,file))throw new Error('目标笔记有未保存改动或待恢复草稿，未追加。')
  }
  apply.onclick=async()=>{
    const ref=active,file=ref?.target
    if(writing||!file)return
    writing=true;controls()
    try{
      assertReady(ref,file)
      status.textContent='正在核对目标…'
      const old=await api('read',ref.project,file)
      const data=prepareAppend(old.text,ref.scope.text,{source:ref.file,target:old.rel??file})
      for(const src of data.images){
        if(ref.draft.images.has(src))throw new Error('选区里有尚未保存的图片，请先保存来源笔记。')
        if(!await api('image',ref.project,ref.file,src))throw new Error('选区引用的图片已找不到，未追加。')
      }
      assertReady(ref,file)
      const result=await api('appendNote',{id:ref.project,source:ref.file,target:old.rel??file,base:old.version,identity:old.identity,suffix:data.suffix})
      await onSaved(ref.project,old.rel??file,result)
      dlg.close()
      notify('已追加到「'+file.split('/').at(-1)+'」，当前笔记未切换。')
    }catch(e){status.textContent=e.message||'无法追加到目标。'}
    finally{writing=false;controls()}
  }
  cancel.onclick=()=>dlg.close()
  search.oninput=paint
  dlg.addEventListener('cancel',e=>{if(writing)e.preventDefault()})
  dlg.addEventListener('close',()=>{const ref=active;if(dlg.open)return;active=null;rm();if(context().record===ref?.record&&ref?.record)focusEditor(ref.record)})
  return {
    async open(){
      if(writing||dlg.open)return
      if(sync()===false)return
      const ctx=context();if(!ctx.project||!ctx.file||!ctx.record)return
      try{
        const ref=active={...ctx,scope:captureSelection(ctx.record),paths:[],target:''}
        rm();status.textContent='读取项目笔记…';controls();dlg.showModal();search.focus()
        const data=await api('notePaths',ref.project)
        if(!still(ref))return
        ref.paths=(data.paths??[]).filter(file=>file.toLowerCase()!==ref.file.toLowerCase())
        status.textContent=data.truncated?'项目笔记较多，列表已截断。':''
        paint()
      }catch(e){if(dlg.open)status.textContent=e.message;else notify(e.message)}
    },isOpen:()=>dlg.open,working:()=>writing
  }
}
