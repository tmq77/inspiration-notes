import {editorViewCtx,serializerCtx} from '@milkdown/kit/core'
import {TextSelection} from '@milkdown/kit/prose/state'
import {closeHistory} from '@milkdown/kit/prose/history'
import {isolateHistory} from '@codemirror/commands'
import {makeNoteLink,headingHref} from './note-navigation.mjs'
import {prepareExtract,sourceExtractRange} from './extract-note-model.mjs'
import {focusEditor} from './editor-actions.mjs'
import './extract-note.css'

const failure=()=>new Error('所选内容无法安全拆分。请选中普通文字或完整的顶层段落。')
const make=(type,text)=>{const node=document.createElement(type);if(text)node.textContent=text;return node}
export function captureSelection(record){
  if(record.kind==='split'){
    const cm=record.editor,{doc,selection:{main}}=cm.state
    const scope=sourceExtractRange(doc.toString(),main.from,main.to)
    return {...scope,current:()=>cm.state.doc===doc,replace:link=>{
      const insert=link+(scope.text.endsWith('\n')?'\n':'')
      cm.dispatch({changes:{from:scope.from,to:scope.to,insert},selection:{anchor:scope.from+link.length},
        annotations:isolateHistory.of('full'),userEvent:'input.extract',scrollIntoView:true})
    }}
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{doc,schema,selection}=view.state
    const {empty,$from,$to}=selection
    if(empty||!(selection instanceof TextSelection))throw failure()
    let {from,to}=selection
    const multi=!$from.sameParent($to)
    if(multi){
      if($from.depth!==1||$to.depth!==1||$from.parentOffset!==0||$to.parentOffset!==$to.parent.content.size)throw failure()
      from=$from.before(1);to=$to.after(1)
    }else if(!['paragraph','heading'].includes($from.parent.type.name)||$from.parent.attrs.fixedAnchor)throw failure()
    const fragment=doc.slice(from,to).content
    const content=multi?fragment:schema.nodes.paragraph.create(null,fragment)
    if(multi){
      let pinned=false
      fragment.descendants(node=>{if(node.attrs.fixedAnchor)pinned=true})
      if(pinned)throw failure()
    }
    const parsed=schema.topNodeType.create(null,content)
    const text=ctx.get(serializerCtx)(parsed)
    return {text,current:()=>view.state.doc===doc,replace:(_markdown,href,label)=>{
      const part=schema.text(label,[schema.marks.link.create({href})])
      const tr=closeHistory(view.state.tr).replaceWith(from,to,multi?schema.nodes.paragraph.create(null,part):part)
      view.dispatch(tr.scrollIntoView())
    }}
  })
}
export function mountExtractNote({api,current,context,sync,onCreated=()=>{},onChange=()=>{},notify=()=>{}}){
  const dialog=make('dialog');dialog.className='extract-note-dialog'
  const heading=make('h2','拆成新笔记');heading.id='extract-note-title'
  dialog.setAttribute('aria-labelledby',heading.id)
  const summary=make('p','先创建新笔记，成功后才把原选区换成链接。可撤销替换，不会删除新文件。')
  const form=make('form')
  const label=make('label','笔记标题');const input=make('input')
  input.maxLength=180;input.required=true;input.autocomplete='off';label.append(input)
  const folderHead=make('strong','目标目录')
  const picker=make('div');picker.className='extract-note-picker'
  const path=make('p');path.className='extract-note-path'
  const rows=make('div');rows.className='extract-note-folders'
  picker.append(path,rows)
  const state=make('p');state.className='extract-note-status';state.setAttribute('role','status')
  const actions=make('div');actions.className='actions'
  const cancel=make('button','取消');cancel.type='button';cancel.className='btn'
  const confirm=make('button','创建并替换');confirm.type='submit';confirm.className='btn solid'
  actions.append(cancel,confirm)
  form.append(label,folderHead,picker,state,actions);dialog.append(heading,summary,form);document.body.append(dialog)
  let active=null,working=false,ready=false,epoch=0
  const controls=()=>{
    confirm.disabled=working||!ready
    cancel.disabled=working;input.disabled=working
    for(const b of rows.querySelectorAll('button'))b.disabled=working
    dialog.setAttribute('aria-busy',String(working))
  }
  async function selectFolder(folder){
    const ref=active,seq=++epoch
    if(!ref)return
    ref.folder=folder;path.textContent=folder?'/'+folder:'项目根目录'
    ready=false;rows.replaceChildren();controls();state.textContent='读取目录…'
    try{
      const items=await api('list',ref.project,folder)
      if(active!==ref||seq!==epoch)return
      const row=(name,to)=>{
        const btn=make('button',name);btn.type='button';btn.className='btn'
        btn.onclick=()=>void selectFolder(to);return btn
      }
      if(folder)rows.append(row('‹ 上一级',folder.split('/').slice(0,-1).join('/')))
      for(const f of items.filter(f=>f.type==='dir'))rows.append(row(f.name,f.rel))
      if(!rows.children.length)rows.append(make('small','没有下级文件夹'))
      ready=true;state.textContent=''
    }catch(err){if(active===ref&&seq===epoch)state.textContent=err.message||'无法读取目标目录。'}
    finally{if(active===ref&&seq===epoch)controls()}
  }
  function still(ref){
    const c=context()
    return ref.record===current()&&ref.project===c.project&&ref.file===c.file&&ref.draft===c.draft&&ref.scope.current()
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    const ref=active
    if(working||!ref||!ready)return
    working=true;controls()
    let created
    try{
      if(!still(ref))throw new Error('选区已经改变，请重新选择。')
      const title=input.value.trim()
      if(!title)throw new Error('请填写笔记标题。')
      const {text,images}=prepareExtract(ref.scope.text,{source:ref.file,folder:ref.folder})
      state.textContent=images.length?'正在检查选区中的图片…':'正在创建新笔记…'
      for(const src of images){
        if(ref.draft?.images?.has(src))throw new Error('选区包含还没保存的图片。请先保存原笔记，再拆分。')
        let image
        try{image=await api('image',ref.project,ref.file,src)}catch{}
        if(!image)throw new Error('无法确认这张图片仍可访问：'+src)
      }
      if(!still(ref))throw new Error('原笔记已变化，请重新选择。')
      state.textContent='正在创建新笔记…'
      created=await api('noteFromTemplate',ref.project,ref.folder,title,text)
      // The new file will never be deleted, even if the source view changed
      // during that asynchronous operation or replacement no longer fits.
      if(still(ref)){
        const link=makeNoteLink(ref.file,created),href=headingHref(ref.file,created,'')
        if(!link||!href)throw new Error('新笔记已创建，原选区没有修改：'+created)
        ref.scope.replace(link,href,created.split('/').at(-1).replace(/\.md$/i,''))
        onChange()
        notify('已拆成新笔记；撤销只恢复原选区。')
      }else notify('新笔记已创建，原选区已变化，未替换。')
      dialog.close()
      Promise.resolve(onCreated(created)).catch(()=>{})
    }catch(err){
      if(created){
        Promise.resolve(onCreated(created)).catch(()=>{})
        state.textContent='新笔记已创建，无法替换原选区：'+created
        ready=false
      }else state.textContent=err.message||'无法创建新笔记，原文未修改。'
    }finally{working=false;controls()}
  }
  cancel.onclick=()=>dialog.close()
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  dialog.addEventListener('close',()=>{
    const ref=active;active=null;epoch++;ready=false
    if(ref?.record===current())focusEditor(ref.record)
  })
  return {
    open(){
      if(working||dialog.open)return false
      if(sync()===false)return false
      const record=current(),ctx=context()
      if(!record||!ctx.project||!ctx.file)return false
      try{
        const scope=captureSelection(record)
        active={...ctx,record,scope}
        input.value='';state.textContent='';dialog.showModal();input.focus()
        void selectFolder(ctx.folder??'')
        return true
      }catch(err){notify(err.message);return false}
    },isOpen:()=>dialog.open,working:()=>working
  }
}
