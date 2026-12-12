import {compareMarkdownLines} from './release-100-model.mjs'
import {icon} from './icons.mjs'
import './note-snapshots.css'

function el(tag,className='',text=''){
  const el=document.createElement(tag)
  if(className)el.className=className
  if(text)el.textContent=text
  return el
}
function button(text,style='btn'){
  const control=el('button',style,text);control.type='button';return control
}
function field(label,id,max){
  const cap=el('label','',label),input=el('input')
  input.type='text';input.id=id;input.maxLength=max
  cap.htmlFor=id
  return {cap,input}
}
const when=new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short'})
const noteName=rel=>rel.split('/').at(-1)??'笔记'
function copyTitle(rel,title){
  const value=Array.from(noteName(rel).replace(/\.md$/i,'')+' · '+title.replace(/[<>:"/\\|?*]/g,' ')).slice(0,130)
  const encoder=new TextEncoder()
  while(encoder.encode(value.join('')).length>245)value.pop()
  return value.join('').trim().replace(/[. ]+$/,'')
}
function shorten(value){
  if(value.length<1600)return value
  return value.slice(0,1600)+'…'
}
function renderLines(root,text,flags){
  const lines=text.split('\n')
  const threshold=280
  let indices=[]
  const showAll=lines.length<=threshold
  if(showAll){indices=lines.map((_,i)=>i)}
  else{
    const chosen=new Set()
    for(let i=0;i<lines.length&&chosen.size<threshold-3;i++){
      if(!flags[i])continue
      for(let j=Math.max(0,i-1);j<=Math.min(i+1,lines.length-1);j++)chosen.add(j)
    }
    if(!chosen.size){indices=Array.from({length:Math.min(20,lines.length)},(_,i)=>i)}
    else indices=Array.from(chosen).sort((a,b)=>a-b)
  }
  const fragment=document.createDocumentFragment()
  let last=-1
  const fold=amount=>fragment.append(el('div','snapshots-fold','省略 '+amount+' 行'))
  for(const index of indices){
    if(index>last+1)fold(index-last-1)
    const row=el('div','snapshots-line'+(flags[index]?' is-diff':''))
    const lineNo=el('span','snapshots-number',String(index+1))
    lineNo.setAttribute('aria-hidden','true')
    row.append(lineNo,el('span','snapshots-source',shorten(lines[index])||' '))
    fragment.append(row);last=index
  }
  if(last<lines.length-1)fold(lines.length-1-last)
  root.replaceChildren(fragment)
}
export function mountNoteSnapshots({api,onRestored=()=>{},canCreate=()=>true}){
  const modal=el('dialog','note-snapshots-dialog')
  modal.id='note-snapshots-dialog';modal.setAttribute('aria-labelledby','note-snapshots-title')
  const header=el('div','snapshots-header'),title=el('h2','','笔记版本'),subtitle=el('p','snapshots-subtitle')
  title.id='note-snapshots-title'
  const close=button('关闭'),headline=el('div')
  headline.append(title,subtitle);header.append(headline,close)
  const createForm=el('form','snapshots-form'),name=field('版本名称','snapshot-version-name',80)
  name.input.placeholder='如：重写前'
  const save=button('保存版本','solid');save.type='submit'
  const nameGroup=el('div');nameGroup.append(name.cap,name.input)
  createForm.append(nameGroup,save)
  const explanation=el('p','snapshots-hint','保存磁盘上的 Markdown 版本，不复制图片等附件。')
  const content=el('div','snapshots-body')
  const menu=el('div','snapshots-menu'),menuTitle=el('h3','','已保存版本'),list=el('div','snapshots-list')
  const none=el('p','snapshots-empty','还没有保存版本。')
  menu.append(menuTitle,list,none)
  const comparison=el('div','snapshots-compare')
  const instruction=el('p','snapshots-empty','选择一个版本，与磁盘当前版比较。')
  const panels=el('div','snapshots-panels'),saved=el('section','snapshots-panel'),current=el('section','snapshots-panel')
  const savedTitle=el('h3','','选中版本'),currentTitle=el('h3','','磁盘当前版')
  const savedLines=el('div','snapshots-lines'),currentLines=el('div','snapshots-lines')
  for(const [pane,label,lines,id] of [[saved,savedTitle,savedLines,'snapshot-saved'],[current,currentTitle,currentLines,'snapshot-current']]){
    label.id=id;lines.tabIndex=0;lines.setAttribute('aria-labelledby',id);lines.setAttribute('role','region')
    pane.append(label,lines)
  }
  panels.append(saved,current)
  const restoreForm=el('form','snapshots-form snapshots-restore'),copyName=field('新笔记名称','snapshot-copy-name',240)
  const copyGroup=el('div');copyGroup.append(copyName.cap,copyName.input)
  const restore=button('另存为新笔记','solid');restore.type='submit'
  restoreForm.append(copyGroup,restore);comparison.append(instruction,panels,restoreForm);content.append(menu,comparison)
  const status=el('p','snapshots-status')
  status.setAttribute('role','status');status.setAttribute('aria-live','polite')
  modal.append(header,createForm,explanation,content,status);document.body.append(modal)

  let scope=null,rows=[],active=null,base=null,working=false
  const say=message=>{status.textContent=message}
  const update=()=>{
    const permitted=Boolean(scope&&base&&canCreate(scope))
    name.input.disabled=working||!permitted
    save.disabled=working||!permitted||!name.input.value.trim()
    close.disabled=working
    restore.disabled=working||!active||!copyName.input.value.trim()
    copyName.input.disabled=working||!active
    for(const item of list.children)item.disabled=working
    none.hidden=Boolean(rows.length);panels.hidden=!active;restoreForm.hidden=!active;instruction.hidden=Boolean(active)
    modal.setAttribute('aria-busy',String(working))
    explanation.textContent=scope&&base&&!permitted?
      '笔记还有未保存的修改。保存后再打开此处，即可创建版本。':'保存磁盘上的 Markdown 版本，不复制图片等附件。'
  }
  function markSelected(){
    for(const item of list.children)item.setAttribute('aria-pressed',String(item.dataset.snapshot===active))
  }
  function drawList(){
    list.replaceChildren(...rows.map(row=>{
      const item=button('','snapshots-item')
      item.dataset.snapshot=row.snapshotId
      item.setAttribute('aria-label',row.title)
      item.append(icon('stack'),el('span','snapshots-item-name',row.title),el('time','snapshots-date',when.format(new Date(row.createdAt))))
      item.lastChild.dateTime=row.createdAt
      item.onclick=()=>void choose(row)
      return item
    }))
    markSelected()
  }
  async function choose(row){
    if(!scope||working)return
    working=true;update();say('正在读取两个版本…')
    try{
      const [historical,latest]=await Promise.all([
        api('snapshotRead',{...scope,snapshotId:row.snapshotId}),api('read',scope.id,scope.rel)
      ])
      base=latest.version
      active=row.snapshotId
      savedTitle.textContent=historical.title
      const {disk,mine}=compareMarkdownLines(historical.text,latest.text)
      renderLines(savedLines,historical.text,disk);renderLines(currentLines,latest.text,mine)
      savedLines.scrollTop=currentLines.scrollTop=0
      copyName.input.value=copyTitle(scope.rel,historical.title)
      markSelected()
      say(historical.text===latest.text?'两个版本的 Markdown 内容相同。':'已标出有变化的行。另存只会新建笔记。')
    }catch(error){say(error?.message||'读取版本失败。')}
    finally{working=false;update()}
  }
  async function open(target){
    if(modal.open)return
    scope={id:target.id,rel:target.rel};rows=[];base=null;active=null
    subtitle.textContent=scope.rel;subtitle.title=scope.rel
    name.input.value=copyName.input.value=''
    drawList()
    working=true;update();say('正在读取版本列表…')
    modal.showModal()
    try{
      const [found,latest]=await Promise.all([api('snapshotList',scope),api('read',scope.id,scope.rel)])
      rows=found;base=latest.version
      drawList();say('')
    }catch(error){say(error?.message||'读取版本失败。')}
    finally{working=false;update();if(!name.input.disabled)name.input.focus()}
  }
  name.input.addEventListener('input',update)
  copyName.input.addEventListener('input',update)
  createForm.onsubmit=async event=>{
    event.preventDefault()
    if(!scope||working||!base||!canCreate(scope)||!name.input.value.trim())return
    working=true;update();say('正在保存版本…')
    try{
      const row=await api('snapshotCreate',{...scope,base,title:name.input.value})
      rows=[row,...rows];name.input.value='';drawList();say('版本已保存。')
    }catch(error){
      if(error?.code==='CONFLICT')base=null
      say((error?.message||'未能保存版本。')+(error?.code==='CONFLICT'?' 关闭窗口后重新打开可刷新版本。':''))
    }finally{working=false;update()}
  }
  restoreForm.onsubmit=async event=>{
    event.preventDefault()
    if(!scope||!active||working||!copyName.input.value.trim())return
    working=true;update();say('正在创建副本…')
    const {id}=scope
    let result
    try{result=await api('snapshotRestore',{...scope,snapshotId:active,name:copyName.input.value})}
    catch(error){say(error?.message||'未能创建副本。')}
    finally{working=false;update()}
    if(result){
      modal.close()
      await onRestored({id,...result})
    }
  }
  close.onclick=()=>{if(!working)modal.close()}
  modal.addEventListener('cancel',event=>{if(working)event.preventDefault()})
  modal.addEventListener('close',()=>{
    if(modal.open)return
    scope=null;rows=[];active=null;base=null;savedLines.replaceChildren();currentLines.replaceChildren()
  })
  return {open,isOpen:()=>modal.open,working:()=>working}
}
