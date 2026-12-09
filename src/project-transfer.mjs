import {icon} from './icons.mjs'
import './project-transfer.css'

const node=(tag,className='',label='')=>{
  const x=document.createElement(tag);x.className=className
  if(label)x.textContent=label
  return x
}
function button(label,kind='btn'){
  const x=node('button',kind,label);x.type='button';return x
}
const volume=n=>n>=1024*1024?(n/1024/1024).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B'
export function initProjectTransfer({menu,trigger,api,projects,active,dirty,blocked,closeMenu,imported}){
  if(!['transferExport','transferInspect','transferImport'].every(name=>typeof window.notes?.[name]==='function'))
    return {working:()=>false,isOpen:()=>false}
  const exportEntry=button('','open-folder'),importEntry=button('','open-folder')
  exportEntry.append(icon('folder'),'导出项目…')
  importEntry.append(icon('folder-open'),'导入项目…')
  for(const entry of [exportEntry,importEntry])entry.setAttribute('aria-haspopup','dialog')
  menu.append(exportEntry,importEntry)
  const modal=node('dialog','transfer-dialog')
  const title=node('h2'), intro=node('p'), content=node('div','transfer-content')
  const status=node('p','transfer-status'), actions=node('div','actions')
  const cancel=button('取消'),confirm=button('','solid')
  title.id='project-transfer-title';modal.setAttribute('aria-labelledby',title.id);status.setAttribute('role','status');status.setAttribute('aria-live','polite')
  actions.append(cancel,confirm);modal.append(title,intro,content,status,actions);document.body.append(modal)
  let working=false,kind='',selected=new Set(),shown=[],preview=null,done=false
  function say(message){status.textContent=message}
  function update(){
    modal.setAttribute('aria-busy',String(working))
    cancel.textContent=done?'关闭':'取消'
    cancel.disabled=working
    confirm.hidden=done
    confirm.disabled=working||(kind==='export'&&(!selected.size||selected.size>100))
    for(const x of content.querySelectorAll('input,button')){
      x.disabled=working||(x.dataset.project!==undefined&&!x.checked&&selected.size>=100)
    }
  }
  function syncExport(){
    const count=selected.size
    const drafts=shown.filter(p=>selected.has(p.id)&&dirty(p.id)).length
    say(drafts?count+' 个项目已选。'+drafts+' 个项目有未保存改动；ZIP 只包含已保存版本。':count+' 个项目已选。包含项目文件和附件，不包含应用设置或草稿。')
    confirm.textContent=drafts?'按已保存版本导出':'导出 ZIP'
    update()
  }
  function buildExport(){
    shown=projects();selected=new Set(shown.length?[shown.some(p=>p.id===active())?active():shown[0].id]:[])
    if(!shown.length){content.append(node('p','transfer-empty','还没有可导出的项目。'));syncExport();return}
    const list=node('div','transfer-list')
    list.setAttribute('role','group');list.setAttribute('aria-label','选择项目')
    if(shown.length>1&&shown.length<=100){
      const all=button('选择全部'),clear=button('清空选择'),bar=node('div','transfer-toolbar')
      bar.append(all,clear);content.append(bar)
      all.onclick=()=>{selected=new Set(shown.map(p=>p.id));for(const x of list.querySelectorAll('input'))x.checked=true;syncExport()}
      clear.onclick=()=>{selected.clear();for(const x of list.querySelectorAll('input'))x.checked=false;syncExport()}
    }
    for(const p of shown){
      const label=node('label','transfer-row'),check=node('input'),text=node('span','transfer-name')
      check.type='checkbox';check.dataset.project=p.id;check.checked=selected.has(p.id)
      const path=node('small','',p.root);path.title=p.root
      text.append(node('strong','',p.name),path)
      check.onchange=()=>{if(check.checked)selected.add(p.id);else selected.delete(p.id);syncExport()}
      label.append(check,text);list.append(label)
    }
    content.append(list);syncExport()
  }
  function buildPreview(){
    content.replaceChildren()
    if(!preview){confirm.textContent='选择 ZIP 和迁入位置';return}
    const path=node('p','transfer-destination','迁入位置：'+preview.destination)
    path.title=preview.destination
    const list=node('ul','transfer-list transfer-preview')
    for(const {source,destination} of preview.projects){
      const row=node('li','transfer-row')
      const names=node('span','transfer-name')
      names.append(node('strong','',source===destination?source:source+' → '+destination))
      if(source!==destination)names.append(node('small','','同名目录已存在，将新建独立目录'))
      row.append(icon('folder'),names);list.append(row)
    }
    content.append(path,list)
    say(preview.archive+' · '+preview.projects.length+' 个项目 · 解压约 '+volume(preview.bytes)+'。不会覆盖已有目录。')
    confirm.textContent='确认导入'
  }
  function show(which){
    if(blocked()||modal.open)return
    closeMenu()
    kind=which;working=false;done=false;preview=null;content.replaceChildren();say('')
    if(which==='export'){
      title.textContent='导出项目'
      intro.textContent='把一个或多个项目放进同一个 ZIP，保留各自的文件夹结构。'
      buildExport()
    }else{
      title.textContent='导入项目'
      intro.textContent='先选择 ZIP 和迁入位置，再确认要新建的项目目录。'
      buildPreview()
    }
    update();modal.showModal()
    ;(content.querySelector('input:checked')||confirm).focus()
  }
  function success(message){
    done=true
    status.classList.add('is-success')
    say(message)
    content.replaceChildren()
  }
  function exportSuccess(result){
    success('已导出 '+result.name+'，共 '+result.projects.length+' 个项目。')
    const list=node('ul','transfer-list transfer-preview')
    for(const name of result.projects)list.append(node('li','transfer-row',name))
    content.append(list)
    if(result.skipped?.length){
      const details=node('details','transfer-skipped'),summary=node('summary','','已跳过 '+result.skipped.length+' 项（链接、临时项或应用数据）')
      const skipped=node('ul','transfer-list transfer-preview')
      for(const name of result.skipped)skipped.append(node('li','transfer-row',name))
      details.append(summary,skipped);content.append(details)
    }
  }
  exportEntry.onclick=()=>show('export')
  importEntry.onclick=()=>show('import')
  confirm.onclick=async()=>{
    if(working||done||confirm.disabled)return
    working=true;update()
    try{
      if(kind==='export'){
        say('选择 ZIP 保存位置后，将开始压缩已保存文件…')
        const answer=await api('transferExport',shown.filter(p=>selected.has(p.id)).map(p=>p.id))
        if(answer)exportSuccess(answer);else syncExport()
      }else if(!preview){
        say('等待选择 ZIP 和迁入位置…')
        preview=await api('transferInspect')
        buildPreview()
        if(!preview)say('尚未选择迁移包。')
      }else{
        say('正在检查、解压并登记项目…')
        const {token}=preview;preview=null
        const result=await api('transferImport',token)
        success('已导入 '+result.projects.length+' 个项目。')
        const list=node('ul','transfer-list transfer-preview')
        for(const p of result.projects)list.append(node('li','transfer-row',p.name))
        content.append(list)
        try{await imported(result.projects)}catch{say('文件和项目已导入；请重新打开项目列表刷新。')}
      }
    }catch(error){
      if(kind==='import'){preview=null;buildPreview()}
      say(error.message||'项目迁移未完成。')
    }finally{
      working=false;update()
      ;(done?cancel:confirm).focus()
    }
  }
  cancel.onclick=()=>{if(!working)modal.close()}
  modal.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  modal.addEventListener('close',()=>{status.classList.remove('is-success');trigger.focus()})
  return {working:()=>working,isOpen:()=>modal.open}
}
