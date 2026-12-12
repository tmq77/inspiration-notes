import './note-properties.css'

const busyMessage='请先保存当前笔记，再编辑属性。'
const matches=(draft,base)=>draft.version===base.version&&(!draft.identity||draft.identity===base.identity)
export function mountNoteProperties({trigger,getContext,sync=()=>{},canOpen=()=>true,request,afterSave=()=>{},notify=()=>{}}){
  const doc=trigger.ownerDocument,dialog=doc.createElement('dialog')
  dialog.id='note-properties-dialog';dialog.className='note-properties'
  dialog.setAttribute('aria-labelledby','note-properties-title')
  dialog.innerHTML=`
    <form class="note-properties-form">
      <header class="note-properties-head">
        <div>
          <p class="note-properties-kicker">笔记管理</p>
          <h2 id="note-properties-title">笔记属性</h2>
          <p class="note-properties-location"></p>
        </div>
        <button class="icon-btn note-properties-close" type="button" aria-label="关闭笔记属性">×</button>
      </header>
      <div class="note-properties-fields">
        <label>日期<input name="date" type="date" min="0001-01-01" max="9999-12-31"></label>
        <label>状态<input name="status" type="text" maxlength="160" autocomplete="off" placeholder="例如：待处理"></label>
        <label class="note-properties-tag-box">标签
          <textarea name="tags" rows="4" maxlength="4000" placeholder="每行一个标签" aria-describedby="note-properties-help"></textarea>
        </label>
      </div>
      <p id="note-properties-help" class="note-properties-help">每行一个标签。属性写回这篇 Markdown，集合和项目标签会读取同一份数据。</p>
      <p class="note-properties-status" role="status"></p>
      <footer class="note-properties-actions">
        <button class="btn note-properties-cancel" type="button">取消</button>
        <button class="btn solid" type="submit">保存属性</button>
      </footer>
    </form>`
  doc.body.append(dialog)
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.setAttribute('aria-controls',dialog.id)
  trigger.setAttribute('aria-expanded','false')
  const form=dialog.querySelector('form')
  const location=form.querySelector('.note-properties-location')
  const message=form.querySelector('.note-properties-status')
  const close=form.querySelector('.note-properties-close'), cancel=form.querySelector('.note-properties-cancel')
  const apply=form.querySelector('[type=submit]')
  const date=form.elements.date,status=form.elements.status,tags=form.elements.tags
  let context=null,base=null,reading=false,saving=false,generation=0
  const editable=()=>Boolean(base!==null&&!reading&&!saving)
  function paint(){
    for(const el of [date,status,tags,apply])el.disabled=!editable()
    close.disabled=cancel.disabled=saving
    form.setAttribute('aria-busy',String(reading||saving))
  }
  function same(current,prior=context){
    return current&&prior&&current.project===prior.project&&current.file===prior.file&&current.draft===prior.draft
  }
  function tell(text,error=false){
    message.textContent=text
    message.classList.toggle('error',error)
  }
  function dismiss(){
    if(!saving&&dialog.open)dialog.close()
  }
  close.addEventListener('click',dismiss);cancel.addEventListener('click',dismiss)
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    // A queued close event may trail an immediate re-open.
    if(dialog.open)return
    generation++;context=null;base=null;reading=false
    trigger.setAttribute('aria-expanded','false')
    if(!doc.activeElement||doc.activeElement===doc.body||doc.activeElement===trigger){
      const restore=trigger.getClientRects().length?trigger:doc.getElementById('more-note-tools')
      restore?.focus({preventScroll:true})
    }
  })
  async function open(){
    if(dialog.open||saving||!canOpen())return
    if(sync()===false)return
    const current=getContext()
    if(!current?.draft)return
    if(current.draft.dirty||current.draft.pendingPaint){notify(busyMessage);return}
    const turn=++generation
    context=current;base=null;reading=true
    form.reset();location.textContent=current.file;tell('正在读取属性…')
    paint()
    dialog.showModal();trigger.setAttribute('aria-expanded','true')
    try{
      const result=await request('notePropertiesRead',current.project,current.file)
      if(!dialog.open||turn!==generation)return
      if(sync()===false){tell(busyMessage,true);return}
      const fresh=getContext()
      if(!same(fresh,current)||fresh.draft.dirty||!matches(fresh.draft,result)){
        tell('笔记状态已变化，请重新打开笔记后再编辑属性。',true);return
      }
      base=result
      date.value=result.properties.date
      status.value=result.properties.status
      tags.value=result.properties.tags.join('\n')
      tell('')
    }catch(error){
      if(dialog.open&&turn===generation)tell(error?.message||'无法读取属性。',true)
    }finally{
      if(dialog.open&&turn===generation){reading=false;paint()}
    }
  }
  trigger.addEventListener('click',()=>void open())
  form.addEventListener('submit',async event=>{
    event.preventDefault()
    if(!editable())return
    if(sync()===false){tell(busyMessage,true);return}
    const wanted=getContext()
    if(!same(wanted)||wanted.draft.dirty||!matches(wanted.draft,base)){tell(busyMessage,true);return}
    const values={date:date.value,status:status.value,tags:tags.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)}
    saving=true;tell('正在保存属性…');paint()
    try{
      const result=await request('notePropertiesWrite',wanted.project,wanted.file,base.version,values,base.identity)
      if(result.changed){
        try{await afterSave(wanted,result)}
        catch{notify('属性已写入原文件，但编辑器未能刷新，请重新打开这篇笔记。');dialog.close();return}
      }
      dialog.close()
      if(result.changed)notify('笔记属性已保存。')
    }catch(error){
      if(error?.code==='CONFLICT')base=null
      tell(error?.message||'未能保存属性。',true)
    }finally{saving=false;paint()}
  })
  return {open,isOpen:()=>dialog.open,working:()=>saving}
}
