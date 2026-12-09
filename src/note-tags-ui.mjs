import {readNoteTags,writeNoteTags,filterTaggedNotes,normalizeNoteTag} from './note-tags-model.mjs'
import './note-tags.css'

function node(name,cls,text) {
  const el=document.createElement(name)
  if(cls) el.className=cls
  if(text!==undefined) el.textContent=text
  return el
}
function button(text,cls,handler) {
  const btn=node('button',cls,text)
  btn.type='button'
  btn.addEventListener('click',handler)
  return btn
}

export function mountNoteTags({api,getContext,onChange,onOpen,notify=()=>{},opener}) {
  const dialog=node('dialog','note-tags-dialog')
  dialog.id='note-tags-dialog'
  dialog.setAttribute('aria-labelledby','note-tags-title')
  dialog.innerHTML=`
    <div class="note-tags-head">
      <div><p class="note-tags-eyebrow">笔记组织</p><h2 id="note-tags-title">项目标签</h2></div>
      <button type="button" class="note-tags-close" aria-label="关闭项目标签">×</button>
    </div>
    <div class="note-tags-grid">
      <section class="note-tags-card">
        <h3>当前笔记</h3>
        <p class="note-tags-filename"></p>
        <div class="note-tags-chips note-tags-edit-chips"></div>
        <form class="note-tags-form">
          <label for="note-tag-input" class="note-tags-sr">笔记标签</label>
          <input id="note-tag-input" placeholder="添加标签" autocomplete="off" maxlength="96">
          <button type="submit">添加</button>
          <button type="button" class="note-tags-cancel-edit" hidden>取消</button>
        </form>
        <p class="note-tags-edit-message" role="status"></p>
      </section>
      <section class="note-tags-card">
        <div class="note-tags-filter-head"><h3>按标签筛选</h3><button class="note-tags-refresh" type="button">刷新</button></div>
        <p>可多选，只查标签，不搜索正文。</p>
        <label class="note-tags-sr" for="note-tags-query">查找标签</label>
        <input id="note-tags-query" class="note-tags-query" placeholder="查找标签" autocomplete="off" maxlength="96">
        <div class="note-tags-chips note-tags-filter-chips" aria-label="筛选标签"></div>
        <p class="note-tags-scan-message" role="status"></p>
        <div class="note-tags-results" aria-label="匹配笔记"></div>
      </section>
    </div>`
  document.body.append(dialog)
  const find=selector=>dialog.querySelector(selector)
  const form=find('.note-tags-form'), input=find('#note-tag-input')
  const editChips=find('.note-tags-edit-chips'), filterChips=find('.note-tags-filter-chips')
  const cancelEdit=find('.note-tags-cancel-edit'), editMessage=find('.note-tags-edit-message')
  const results=find('.note-tags-results'), scanMessage=find('.note-tags-scan-message')
  const refreshButton=find('.note-tags-refresh'), filterInput=find('#note-tags-query')
  const submit=form.querySelector('[type=submit]')
  const chosen=new Set()
  let projectId, index=new Map(), version=0, loading=false, pendingScan=false, applying=false, scanState=''
  let editing=null, editorIdentity=null, editorSignature='', filterSignature='', resultSignature=''

  function resetEditor() {
    editing=null;input.value='';submit.textContent='添加';cancelEdit.hidden=true
  }
  function renderEditor(context,tags,error) {
    const identity=context.draft??context.relativePath
    if(editorIdentity!==identity){editorIdentity=identity;resetEditor();editMessage.textContent=''}
    const active=Boolean(context.relativePath && context.draft)
    form.hidden=!active||Boolean(error)
    input.disabled=applying;submit.disabled=applying;cancelEdit.disabled=applying
    find('.note-tags-filename').textContent=active?context.relativePath:'尚未打开笔记'
    const signature=JSON.stringify([active,tags,error,applying])
    if(signature===editorSignature)return
    editorSignature=signature
    editChips.replaceChildren()
    if(error) editMessage.textContent=error
    else if(active&&!tags.length) editChips.append(node('span','note-tags-muted','还没有标签'))
    for(const tag of tags) {
      const wrap=node('span','note-tags-edit-chip')
      const edit=button(tag,'note-tags-edit',()=>{
        editing=tag;input.value=tag;submit.textContent='更新';cancelEdit.hidden=false
        editMessage.textContent='';input.focus();input.select()
      })
      edit.setAttribute('aria-label','编辑标签 '+tag)
      const remove=button('×','note-tags-remove',()=>apply('remove',tag))
      remove.setAttribute('aria-label','移除标签 '+tag)
      edit.disabled=remove.disabled=applying
      wrap.append(edit,remove);editChips.append(wrap)
    }
  }

  function render() {
    const context=getContext()
    const {tags,error}=context.draft?readNoteTags(context.markdown):{tags:[],error:null}
    renderEditor(context,tags,error)
    const rows=[...index.values()].filter(item=>item.rel!==context.relativePath || !context.draft)
    if(context.relativePath&&tags.length&&!error) rows.push({rel:context.relativePath,tags})
    rows.sort((a,b)=>a.rel.localeCompare(b.rel,undefined,{numeric:true}))
    const counts=new Map()
    for(const row of rows) for(const tag of row.tags) {
      const key=normalizeNoteTag(tag), current=counts.get(key)
      if(current)current.count++
      else counts.set(key,{tag,count:1})
    }
    // Keep active filters even when the last matching note disappeared; the
    // user can clear them rather than silently seeing unrelated notes.
    for(const key of chosen)if(!counts.has(key))counts.set(key,{tag:key,count:0})
    const query=normalizeNoteTag(filterInput.value)
    const filters=[...counts].filter(([key])=>chosen.has(key)||key.includes(query))
      .sort((a,b)=>Number(chosen.has(b[0]))-Number(chosen.has(a[0]))||b[1].count-a[1].count||a[1].tag.localeCompare(b[1].tag))
    const shown=filters.slice(0,120)
    const fsig=JSON.stringify([shown,[...chosen]])
    if(fsig!==filterSignature){
      filterSignature=fsig
      const previous=document.activeElement?.dataset?.tagKey
      filterChips.replaceChildren()
      for(const [key,{tag,count}] of shown) {
        const toggle=button(tag+' · '+count,'note-tags-filter',()=>{
          if(chosen.has(key)) chosen.delete(key)
          else chosen.add(key)
          render()
        })
        toggle.setAttribute('aria-pressed',String(chosen.has(key)))
        toggle.setAttribute('aria-label','筛选标签 '+tag)
        toggle.dataset.tagKey=key
        filterChips.append(toggle)
        if(key===previous) toggle.focus()
      }
    }
    const matched=filterTaggedNotes(rows,[...chosen])
    const rsig=JSON.stringify([matched.slice(0,150),loading,scanState,Boolean(chosen.size)])
    if(rsig!==resultSignature){
      resultSignature=rsig
      results.replaceChildren()
      for(const row of matched.slice(0,150)) {
        const entry=button('','note-tags-result',()=>{
          const now=getContext()
          if(now.projectId!==projectId||applying)return
          dialog.close()
          onOpen(row.rel)
        })
        entry.append(node('strong','',row.rel.split('/').at(-1)),node('small','',row.rel))
        results.append(entry)
      }
      if(!loading && !matched.length) results.append(node('span','note-tags-muted',chosen.size?'没有匹配这些标签的笔记':'还没有带标签的笔记'))
    }
    scanMessage.textContent=[loading?'正在读取笔记标签…':scanState,filters.length>shown.length?'标签较多，可输入关键词缩小范围。':'',matched.length>150?`共 ${matched.length} 篇，显示前 150 篇。请继续筛选。`:''].filter(Boolean).join(' ')
    refreshButton.disabled=loading||applying
  }

  async function scan() {
    if(!dialog.open||!projectId)return
    if(loading){pendingScan=true;return}
    const id=projectId, token=++version
    loading=true;scanState='';render()
    try {
      const data=await api('noteTagHeads',id)
      if(token!==version||getContext().projectId!==id||!dialog.open)return
      const next=new Map()
      let ignored=0, i=0
      for(const {rel,head} of data.entries) {
        if(i++ && i%24===0){
          await new Promise(resolve=>setTimeout(resolve,0))
          if(token!==version||getContext().projectId!==id||!dialog.open)return
        }
        const {tags,error}=readNoteTags(head)
        if(error)ignored++
        if(tags.length)next.set(rel,{rel,tags})
      }
      index=next
      scanState=[data.truncated?'项目较大，部分笔记未纳入索引。':'',ignored?`已跳过 ${ignored} 份不受支持的 YAML 元数据。`:''].filter(Boolean).join(' ')
    } catch(e) {
      if(token===version&&dialog.open)scanState=e.message||'项目标签读取失败。'
    } finally {
      if(token===version) {
        loading=false
        if(dialog.open)render()
        if(pendingScan){pendingScan=false;void scan()}
      }
    }
  }

  function refresh({rescan=false}={}) {
    if(!dialog.open)return
    const id=getContext().projectId
    if(id!==projectId) {
      projectId=id;chosen.clear();filterInput.value='';index=new Map();version++;loading=false;pendingScan=false;scanState=''
      rescan=true
    }
    render()
    if(rescan)void scan()
  }

  async function apply(action,tag) {
    if(applying)return
    const original=getContext()
    if(!original.draft||!original.relativePath)return
    const existing=readNoteTags(original.markdown)
    if(existing.error){editMessage.textContent=existing.error;return}
    const same=(a,b)=>normalizeNoteTag(a)===normalizeNoteTag(b)
    const next=action==='remove'?existing.tags.filter(x=>!same(x,tag)):
      editing===null?[...existing.tags,input.value]:
      existing.tags.map(x=>same(x,editing)?input.value:x)
    try {
      const nextMarkdown=writeNoteTags(original.markdown,next)
      applying=true;render()
      if(nextMarkdown!==original.markdown) {
        const current=getContext()
        if(current.projectId!==original.projectId||current.relativePath!==original.relativePath||current.draft!==original.draft||current.markdown!==original.markdown)
          throw new Error('笔记已切换，请重试。')
        await onChange(nextMarkdown,original)
        notify('标签已更新到当前笔记的草稿。')
      }
      resetEditor()
      editMessage.textContent=nextMarkdown===original.markdown?'标签没有变化。':'标签已更新到草稿，保存笔记后写入文件。'
    } catch(e){editMessage.textContent=e.message||'无法修改标签。'}
    finally{applying=false;if(dialog.open)render()}
  }

  form.addEventListener('submit',e=>{e.preventDefault();void apply('write')})
  cancelEdit.addEventListener('click',()=>{resetEditor();editMessage.textContent='';input.focus()})
  refreshButton.addEventListener('click',()=>refresh({rescan:true}))
  filterInput.addEventListener('input',render)
  find('.note-tags-close').addEventListener('click',()=>{if(!applying)dialog.close()})
  dialog.addEventListener('cancel',event=>{if(applying)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    version++;pendingScan=false;loading=false
    resetEditor();editMessage.textContent='';editorIdentity=null
    opener?.focus()
  })
  return {
    open(){
      const ctx=getContext()
      if(!ctx.projectId||dialog.open)return
      dialog.showModal()
      refresh({rescan:true})
    },
    refresh,
    isOpen:()=>dialog.open
  }
}
