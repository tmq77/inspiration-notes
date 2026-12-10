import {icon} from './icons.mjs'
import './note-intake.css'

function el(tag,cls='',text=''){
  const n=document.createElement(tag);n.className=cls
  n.textContent=text
  return n
}
function button(text,{cls='btn',glyph}={}){
  const b=el('button',cls,text);b.type='button'
  if(glyph)b.prepend(icon(glyph))
  return b
}
const statuses={ready:'可收录',renamed:'另存名称',skipped:'跳过'}

export function mountNoteIntake({api,getDestination,onImported,openImported,notice}){
  const modal=el('dialog','intake-dialog')
  modal.setAttribute('aria-labelledby','intake-title')
  const top=el('header','intake-head')
  const emblem=el('span','intake-emblem');emblem.append(icon('folder-plus'));emblem.setAttribute('aria-hidden','true')
  const titles=el('div')
  const title=el('h2','','批量收录');title.id='intake-title'
  const intro=el('p','','复制 Markdown 和可安全定位的本地图片，不移动来源文件。')
  titles.append(title,intro);top.append(emblem,titles)
  const body=el('div','intake-body')
  const picker=el('div','intake-picker')
  const files=button('选择 Markdown…',{glyph:'file-plus'}),folders=button('选择文件夹…',{glyph:'folder-open'})
  picker.append(files,folders)
  const destination=el('section','intake-destination')
  const destTitle=el('strong','','存入目录')
  const destPath=el('span','intake-path')
  const editDest=button('更改目录')
  const dirbar=el('div','intake-destbar')
  dirbar.append(destTitle,destPath,editDest);destination.append(dirbar)
  const browser=el('div','intake-folders');browser.hidden=true
  const up=button('上一级',{glyph:'up'})
  const folderList=el('div','intake-folder-list');folderList.setAttribute('aria-label','子文件夹')
  browser.append(up,folderList);destination.append(browser)
  const modeSection=el('div','intake-options')
  const modeTitle=el('span','','遇到同名')
  const modes=el('div','intake-segment');modes.setAttribute('role','group');modes.setAttribute('aria-label','遇到同名')
  const skipMode=button('跳过'),renameMode=button('另存名称')
  modeTitle.id='intake-mode-title';modes.append(skipMode,renameMode)
  modeSection.append(modeTitle,modes)
  const preview=el('div','intake-preview')
  const warningBox=el('ul','intake-warnings')
  const status=el('p','intake-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite')
  const bottom=el('footer','intake-actions')
  const cancel=button('取消'),confirm=button('确认收录',{cls:'solid',glyph:'check'})
  bottom.append(cancel,confirm)
  body.append(picker,destination,modeSection,preview,warningBox,status)
  modal.append(top,body,bottom);document.body.append(modal)

  let target=null,source=null,mode='skip',busy=false,plan=null,finished=false,focusBefore=null,folderRequest=0
  function say(text){status.textContent=text}
  function paint(){
    modal.setAttribute('aria-busy',String(busy))
    cancel.disabled=busy;cancel.textContent=finished?'关闭':'取消'
    confirm.disabled=busy||!plan?.items.some(i=>i.status!=='skipped')
    confirm.hidden=finished
    for(const control of [files,folders,skipMode,renameMode,editDest,up,...folderList.querySelectorAll('button')])control.disabled=busy
    up.disabled=busy||!target?.rel
    editDest.setAttribute('aria-expanded',String(!browser.hidden))
    picker.hidden=finished;destination.hidden=finished;modeSection.hidden=finished
    skipMode.setAttribute('aria-pressed',String(mode==='skip'));renameMode.setAttribute('aria-pressed',String(mode==='rename'))
    destPath.textContent=target?target.name+(target.rel?' / '+target.rel:' / 项目根目录'):''
    destPath.title=destPath.textContent
    editDest.textContent=browser.hidden?'更改目录':'收起目录'
  }
  function warnings(values){
    warningBox.replaceChildren(...values.map(value=>el('li','',value)))
    warningBox.hidden=!values.length
  }
  function paintPreview(){
    preview.replaceChildren()
    if(!plan){
      preview.append(el('div','intake-empty','选择多个 Markdown、选择文件夹，或拖入要收录的文件。'))
      warnings([])
      return
    }
    if(!plan.items.length){
      preview.append(el('div','intake-empty','没有找到可收录的 Markdown。'))
      warnings(plan.warnings);return
    }
    const list=el('ul','intake-list');list.setAttribute('aria-label','收录预览')
    for(const item of plan.items){
      const row=el('li','intake-row')
      const names=el('div','intake-row-names'),sourceText=el('strong','',item.source)
      const destinationText=el('small','','→ '+item.target);destinationText.title=item.target
      names.append(sourceText,destinationText);sourceText.title=item.source
      const tag=el('span','intake-tag',statuses[item.status]||'跳过');tag.dataset.status=item.status
      row.append(names,tag);list.append(row)
    }
    preview.append(list);warnings(plan.warnings)
  }
  async function inspect(){
    plan=null;paintPreview()
    if(!source){say('同名文件和文件夹不会被覆盖。');paint();return}
    busy=true;say('正在检查 '+source.count+' 项来源…');paint()
    try{
      plan=await api('intakeInspect',target.id,target.rel,source.token,mode)
      paintPreview()
      const count=plan.items.filter(i=>i.status!=='skipped').length
      say('可收录 '+count+' 篇，跳过 '+(plan.items.length-count)+' 篇。确认前不会写入。')
    }catch(e){say(e?.message||'无法生成收录预览。')}
    finally{busy=false;paint()}
  }
  async function pick(kind){
    if(busy)return
    busy=true;say('正在选择来源…');paint()
    try{
      const selection=await api('intakePick',kind)
      if(selection)source=selection
    }catch(e){busy=false;paint();say(e?.message||'无法打开文件选择器。');return}
    busy=false;await inspect()
  }
  async function loadFolders(focusKey){
    const ticket=++folderRequest
    folderList.replaceChildren()
    try{
      const children=(await api('list',target.id,target.rel)).filter(x=>x.type==='dir')
      if(ticket!==folderRequest||browser.hidden||!modal.open)return
      if(!children.length){folderList.append(el('span','intake-no-folders','没有子文件夹。'));return}
      for(const dir of children){
        const child=button(dir.name,{glyph:'folder'});child.title=dir.rel;child.dataset.rel=dir.rel
        child.onclick=()=>void chooseDir(dir.rel)
        folderList.append(child)
      }
      if(focusKey)Array.from(folderList.querySelectorAll('button')).find(b=>b.dataset.rel===focusKey)?.focus()
    }catch(e){if(ticket===folderRequest&&!browser.hidden&&modal.open)folderList.append(el('span','intake-no-folders',e?.message||'无法打开目录。'))}
  }
  async function chooseDir(rel){
    if(busy)return
    const previous=target.rel
    target={...target,rel};paint()
    if(source)await inspect()
    if(!browser.hidden){
      await loadFolders(previous)
      if(!browser.contains(document.activeElement))editDest.focus()
    }
  }
  files.onclick=()=>void pick('files');folders.onclick=()=>void pick('folders')
  skipMode.onclick=()=>{if(mode!=='skip'){mode='skip';void inspect()}}
  renameMode.onclick=()=>{if(mode!=='rename'){mode='rename';void inspect()}}
  editDest.onclick=()=>{browser.hidden=!browser.hidden;paint();if(!browser.hidden)void loadFolders()}
  up.onclick=()=>void chooseDir(target.rel.split('/').slice(0,-1).join('/'))
  cancel.onclick=()=>modal.close()
  modal.addEventListener('cancel',event=>{if(busy)event.preventDefault()})
  modal.addEventListener('close',()=>{if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true})})
  function finish(result){
    finished=true
    const count=result.imported.length
    preview.replaceChildren(el('h3','', '已收录 '+count+' 篇，跳过 '+result.skipped.length+' 篇'))
    if(count){
      const list=el('ul','intake-list');list.setAttribute('aria-label','已收录的笔记')
      for(const rel of result.imported){
        const row=el('li','intake-row')
        if(typeof openImported==='function'){
          const link=button(rel,{glyph:'file'});link.title=rel
          link.onclick=()=>{modal.close();void openImported(rel,target)}
          row.append(link)
        }else row.append(el('span','',rel))
        list.append(row)
      }
      preview.append(list)
    }
    warnings(result.warnings)
    say('来源文件未改动。')
  }
  confirm.onclick=async()=>{
    if(busy||!plan?.items.some(i=>i.status!=='skipped'))return
    busy=true;say('正在收录…');paint()
    try{
      const result=await api('intakeCommit',plan.token)
      finish(result)
      try{await onImported?.(result,target)}catch{say('文件已收录，但目录列表暂未刷新。')}
    }catch(e){
      const message=e?.message||'收录失败。'
      busy=false
      await inspect()
      say(message+' '+status.textContent)
    }finally{busy=false;paint();if(finished)cancel.focus()}
  }
  async function open(grant,{onboarding=false}={}){
    if(modal.open){
      if(!busy&&!finished&&grant?.token){source=grant;await inspect()}
      return
    }
    target=getDestination()
    if(!target){notice?.('请先打开一个项目，再选择收录位置。');return}
    target={...target,rel:target.rel||''}
    intro.textContent=onboarding?'复制文件，不移动原件。若笔记彼此链接，建议从「打开已有文件夹」按原目录打开，避免收录时的同名改动指错笔记。':'复制 Markdown 和可安全定位的本地图片，不移动来源文件。'
    focusBefore=document.activeElement
    source=grant?.token?grant:null;plan=null;busy=false;finished=false;mode='skip'
    browser.hidden=true;folderRequest++;folderList.replaceChildren()
    paintPreview();paint();modal.showModal()
    await inspect()
    if(!source&&!busy)files.focus()
  }
  return {open,isOpen:()=>modal.open,working:()=>busy}
}
