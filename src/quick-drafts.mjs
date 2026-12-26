import {QuickDraftSession,suggestNoteName} from './quick-draft-session.mjs'
import {icon} from './icons.mjs'
import './quick-drafts.css'

export function mountQuickDrafts({$,api,notify,context,allowed,chooseProject,published}){
  const enabled=['quickDraftList','quickDraftSave','quickDraftRemove','quickDraftPublish']
    .every(name=>typeof window.notes[name]==='function')
  const dialog=$('jot'),field=$('jot-text'),name=$('jot-name'),status=$('jot-status')
  const history=$('jot-history'),list=$('jot-list'),confirm=$('jot-confirm')
  let session,scope,project,parent,timer,view='write',locked=false,composing=false
  let saveError=null
  const isOpen=()=>dialog.open
  const working=()=>isOpen()&&(locked||composing)
  const focus=()=>field.focus({preventScroll:true})

  function message(value,failed=false){
    if(status.textContent!==value)status.textContent=value
    status.dataset.error=String(failed)
  }
  function writingActions(){
    const writing=view==='write',hasText=Boolean(field.value.trim())
    const empty=!session.record&&!hasText
    $('jot-remove').hidden=!writing||empty||Boolean(saveError)
    $('jot-new').hidden=view!=='history'&&(!writing||empty||Boolean(saveError))
    $('jot-to-file').disabled=!hasText
    const label=hasText?'保留并收起':'收起'
    if($('jot-keep').textContent!==label)$('jot-keep').textContent=label
    $('jot-discard').hidden=!writing||!saveError
  }
  function paint(){
    const writing=view==='write',archive=view==='history'
    if(history.getAttribute('aria-expanded')!==String(archive)){
      history.setAttribute('aria-expanded',String(archive))
      history.textContent=archive?'返回编辑':'草稿列表'
      history.prepend(icon(archive?'left':'stack'))
    }
    const source=scope===null?'本机 · 未归档':scope===project?.id?project.name:'本机 · 原项目未关联'
    $('jot-project').textContent=archive?(project?.name||'本机'):source
    dialog.dataset.view=view
    $('jot-list').hidden=!archive
    $('jot-body').hidden=archive
    $('jot-publish').hidden=view!=='publish'
    $('jot-delete-info').hidden=view!=='remove'
    writingActions()
    $('jot-to-file').hidden=!writing
    $('jot-keep').hidden=!writing
    $('jot-back').hidden=writing||archive
    $('jot-confirm').hidden=writing||archive
    const create=project?'创建笔记':'选择文件夹并创建'
    confirm.textContent=view==='discard'?'放弃并收起':view==='remove'?'确认移除':create
    confirm.classList.toggle('danger',view==='remove'||view==='discard')
    field.readOnly=locked||!writing
    name.readOnly=locked
    history.disabled=locked||!writing&&!archive
    dialog.setAttribute('aria-busy',String(locked))
  }
  function show(next){
    view=next
    $('jot-copy').hidden=true
    paint()
    if(view==='write'){
      if(saveError)showSaveError(saveError)
      else message(session.record?'已保存在本机 · 未写入 Markdown 文件':'仅在本机保留，存为笔记时再命名。')
      focus()
    }
  }
  function start(record=null,id=project?.id??null){
    clearTimeout(timer)
    scope=id
    saveError=null
    session=new QuickDraftSession(data=>api('quickDraftSave',id,data),record)
    field.value=session.text
    name.value=''
    show('write')
    field.setSelectionRange(field.value.length,field.value.length)
  }
  function open(){
    if(!enabled||isOpen()||!allowed())return
    ;({project,parent}=context())
    start()
    dialog.showModal()
    focus()
  }
  function showSaveError(error){
    saveError=error
    message('本机保存失败，文字仍在。'+error.message,true)
    $('jot-copy').hidden=error.code!=='CONFLICT'
    writingActions()
  }
  async function flush(){
    clearTimeout(timer)
    const current=session
    if(!current)return true
    if(composing)return false
    try{
      if(current.dirty||current.writing){
        message('正在保存到本机…')
        await current.flush()
        if(session===current&&!composing){
          saveError=null
          message('已保存在本机 · 未写入 Markdown 文件')
          $('jot-copy').hidden=true
          paint()
        }
      }
      return !current.dirty
    }catch(error){
      if(session===current)showSaveError(error)
      return false
    }
  }
  // Commands serialize with the autosave. The native close check also waits
  // for a pending edit; it never treats an unconfirmed draft as durable.
  async function run(action){
    if(locked||composing||!isOpen())return
    locked=true
    paint()
    try{
      if(await flush())await action()
    }catch(error){
      message(error.message||'操作未完成，请重试。',true)
      $('jot-copy').hidden=error.code!=='CONFLICT'
    }finally{
      locked=false
      if(isOpen())paint()
    }
  }
  function changed(event){
    // A pending save drains queued edits immediately. Keep IME candidates
    // out of the revision chain until the composition has committed.
    if(composing||event?.isComposing)return
    session.edit(field.value)
    saveError=null
    $('jot-copy').hidden=true
    clearTimeout(timer)
    message(session.dirty||session.writing?'正在记录…':session.record?'已保存在本机':'仅在本机保留')
    writingActions()
    if(session.dirty)timer=setTimeout(()=>void flush(),350)
  }
  field.addEventListener('input',changed)
  dialog.addEventListener('compositionstart',()=>{composing=true;clearTimeout(timer)})
  dialog.addEventListener('compositionend',event=>{
    composing=false
    if(event.target===field)changed()
  })

  function addGroup(id,title,records){
    if(!records.length)return
    const head=document.createElement('h3')
    head.textContent=title
    list.append(head)
    for(const row of records){
      const b=document.createElement('button'),text=document.createElement('span'),time=document.createElement('small')
      b.type='button';b.className='jot-entry'
      text.textContent=row.text.trim().slice(0,100)||'空白随手记'
      time.textContent=new Date(row.updated).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
      b.append(icon('file'),text,time)
      b.onclick=()=>{if(!locked)start(row,row.orphanProject??id)}
      list.append(b)
    }
  }
  async function archive(){
    const id=project?.id
    const issues=[]
    async function readGroup(group,label){
      try{
        const result=await api('quickDraftList',group,{recover:true})
        if(Array.isArray(result))return result
        if(result.skipped)issues.push(label+'有 '+result.skipped+' 条随手记无法读取，已保留原文件。')
        return result.records
      }catch{
        issues.push(label+'的随手记暂时无法读取，请稍后重试。')
        return []
      }
    }
    const records=id?await readGroup(id,'当前项目'):[]
    const local=await readGroup(null,'本机未归档区')
    list.replaceChildren()
    if(id)addGroup(id,project.name,records)
    addGroup(null,'未归档',local.filter(row=>!row.orphanProject))
    addGroup(null,'原项目未关联',local.filter(row=>row.orphanProject))
    show('history')
    if(issues.length)message(issues.join(' '),true)
    else message(records.length||local.length?'选择一条继续编辑。':'尚无随手记，写下第一句话吧。')
    ;(list.querySelector('button')??$('jot-new')).focus()
  }
  function close(){void run(()=>dialog.close())}
  function back(){
    if(locked||composing)return
    if(view!=='write')show('write')
    else close()
  }
  async function publish(){
    const title=name.value.trim()
    if(!title){message('请填写笔记名称。',true);name.focus();return}
    const target=project??await chooseProject()
    if(!target)return
    const {id,version}=session.record
    const result=await api('quickDraftPublish',scope,id,version,target.id,parent,title)
    dialog.close()
    let feedback='已创建「'+result.rel+'」。'
    if(result.retained)feedback+='本机随手记仍保留。'
    try{await published(target,result.rel)}
    catch{feedback+='暂时无法刷新目录。'}
    notify(feedback)
  }

  $('jot-open').onclick=open
  $('jot-close').onclick=$('jot-keep').onclick=close
  $('jot-back').onclick=back
  $('jot-new').onclick=()=>void run(()=>start())
  history.onclick=()=>void run(()=>view==='history'?show('write'):archive())
  $('jot-copy').onclick=()=>{
    if(locked||composing)return
    const text=field.value
    start(null,scope===project?.id?scope:null)
    field.value=text
    changed()
    void flush()
  }
  $('jot-to-file').onclick=()=>void run(()=>{
    if(!session.record||!session.text.trim())return
    name.value=suggestNoteName(session.text)
    $('jot-folder').textContent=project?'保存到 '+[project.name,parent].filter(Boolean).join(' / '):'选择本地文件夹后再创建笔记。'
    show('publish')
    message('同名文件不会被覆盖。')
    name.focus();name.select()
  })
  $('jot-remove').onclick=()=>void run(()=>{
    show('remove')
    message('只移除此条随手记，不影响项目里的文件。')
    $('jot-back').focus()
  })
  $('jot-discard').onclick=()=>{
    if(locked||composing||session.writing||!saveError)return
    show('discard')
    message('放弃这次未保存的文字？本机已有的版本会保留。',true)
    $('jot-back').focus()
  }
  confirm.onclick=()=>{
    if(view==='discard'){
      if(!locked&&!composing&&!session.writing&&saveError)dialog.close()
      return
    }
    void run(confirmAction)
  }
  async function confirmAction(){
    if(view==='publish')return publish()
    if(view==='remove'){
      const {id,version}=session.record
      await api('quickDraftRemove',scope,id,version)
      start()
      message('已从本机移除。')
    }
  }
  name.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&!composing){e.preventDefault();confirm.click()}
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();back()})
  function shortcut(e){
    if(!enabled||!(e.ctrlKey||e.metaKey)||e.altKey)return false
    const key=e.key.toLowerCase()
    if(e.shiftKey&&key==='n'){
      e.preventDefault();e.stopImmediatePropagation()
      if(!e.repeat)open()
      return true
    }
    if(!isOpen())return false
    if(['n','s','w','p','f','tab',','].includes(key)){
      e.preventDefault();e.stopImmediatePropagation()
      if(key==='s'&&view==='write'&&!locked)void flush()
      if(key==='w')back()
    }
    return true
  }
  return {enabled,open,isOpen,working,flush,shortcut}
}
