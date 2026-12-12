import { rankNotes } from './note-navigation.mjs'
import { icon } from './icons.mjs'

export function quickOpenStatus({query,visible,total,truncated}){
  if(!visible&&!truncated)return query?'没有匹配的文件名或路径。':'当前项目暂无 Markdown 笔记。'
  let summary='已扫描的路径中没有 Markdown 笔记'
  if(visible)summary='显示 '+visible+(total>visible?' / '+total:'')+' 篇'
  else if(query)summary='已扫描的文件名或路径中没有匹配项'
  return summary+(truncated?' · 项目过大，索引不完整':'')
}

export function quickTextStatus({items,total,scanned,skipped,truncated}){
  let matches=total?'找到 '+total+' 篇':'未找到匹配的原文'
  if(items.length<total)matches='显示 '+items.length+' / '+total+' 篇'
  const details=[matches,'已检索 '+scanned+' 篇']
  if(skipped)details.push('跳过 '+skipped+' 篇')
  if(truncated)details.push('范围不完整')
  return details.join(' · ')
}

// Keep a compact first view, then reserve expanded space until this dialog closes.
export function quickResultRows(previous,count){
  return Math.min(6,Math.max(2,previous,count))
}

// A re-read may move a hit or remove it. Never apply the old row number to a new file.
export function quickSelection(saved,id,mode,query,items){
  if(!saved||!query||saved.project!==id||saved.mode!==mode||saved.query!==query)return {index:0,scrollTop:0}
  const index=items.findIndex(item=>item.rel===saved.rel)
  return {index,scrollTop:index<0?0:saved.scrollTop}
}

export function createQuickOpen({
  $,getProject,index,recents,search,cancelSearch,openNote,allowed,beforeOpen=()=>{},
  onReturn=()=>{},canReference=()=>false,reference
}){
  const dialog=$('quick-open'),input=$('quick-query'),list=$('quick-results')
  const supportsText=typeof search==='function'
  const textScope='包含 YAML、代码和已打开的未保存草稿'
  const feedback=node('span','quick-message')
  const full=node('button','quick-full-switch','改搜全文')
  const clear=node('button','quick-clear')
  const compare=node('button','quick-reference')
  for(const button of [full,clear,compare]){button.type='button';button.hidden=true}
  full.onclick=()=>begin('text')
  $('quick-status').append(icon('search'),feedback,full)
  clear.append(icon('close'))
  clear.setAttribute('aria-label','清空搜索')
  clear.onclick=()=>{
    input.value=''
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.focus()
  }
  input.after(clear)
  compare.append(icon('split'),'并排参考',node('kbd','','Alt+↵'))
  compare.setAttribute('aria-label','并排参考')
  compare.setAttribute('aria-keyshortcuts','Alt+Enter')
  compare.onclick=()=>select(selected,true)
  $('quick-section').after(compare)
  let project=null,mode='files',files=null,fileError='',selected=0,results=[],rows=0
  let serial=0,timer,searching=false,composing=false
  let last=null,resume=null,total=0
  function node(tag,cls,value){
    const el=document.createElement(tag)
    if(cls)el.className=cls
    if(value)el.textContent=value
    return el
  }
  function remember(mark){
    last=mark
    onReturn(mark)
  }
  function highlight(next){
    selected=next===null||!results.length?-1:Math.min(results.length-1,Math.max(0,next))
    for(const [i,el] of [...list.children].entries())el.setAttribute('aria-selected',String(i===selected))
    const chosen=list.children[selected]
    compare.hidden=!chosen||!canReference()
    if(!chosen){input.removeAttribute('aria-activedescendant');return}
    if(!compare.hidden)compare.title='并排参考「'+results[selected].rel+'」的上次保存版 (Alt+Enter)'
    input.setAttribute('aria-activedescendant',chosen.id)
    if(chosen.offsetTop<list.scrollTop)list.scrollTop=chosen.offsetTop
    else if(chosen.offsetTop+chosen.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=chosen.offsetTop+chosen.offsetHeight-list.clientHeight
  }
  function select(i,asReference=false){
    const item=results[i]
    if(!item||!dialog.open||composing||project.id!==getProject()?.id)return
    if(asReference&&!canReference())return
    const query=input.value.trim()
    if(query)remember({project:project.id,mode,query,rel:item.rel,index:i,total,scrollTop:list.scrollTop,rows})
    dialog.close()
    if(asReference)reference(item.rel)
    else if(mode==='text')openNote(item.rel,{query,line:item.line})
    else openNote(item.rel)
  }
  function textHit(copy,{rel,line,snippet,from,to,draft}){
    const header=node('span','quick-hit-head')
    const path=node('strong','quick-hit-path')
    const start=rel.lastIndexOf('/')+1
    if(start)path.append(node('small','',rel.slice(0,start)))
    path.append(node('span','',rel.slice(start)))
    path.title=rel
    header.append(path)
    if(draft)header.append(node('span','quick-draft','草稿'))
    header.append(node('span','quick-line','第 '+line+' 行'))
    const preview=node('span','quick-snippet')
    preview.append(node('span','quick-prefix',snippet.slice(0,from)),
      node('mark','',snippet.slice(from,to)),node('span','quick-suffix',snippet.slice(to)))
    copy.append(header,preview)
  }
  function paint(items,section,status,busy=false,count=items.length){
    results=items
    total=count
    const query=input.value.trim()
    const position=quickSelection(busy?null:resume,project.id,mode,query,items)
    if(!busy&&resume){
      if(position.index<0){
        remember(null)
        if(items.length)status='上次结果已失效，请重新选择 · '+status
      }else remember({...resume,index:position.index,total})
      resume=null
    }
    rows=quickResultRows(rows,items.length)
    list.style.setProperty('--quick-rows',rows)
    $('quick-section').textContent=section
    $('quick-hint').hidden=!supportsText||Boolean(query)
    clear.hidden=!input.value
    full.hidden=!supportsText||mode!=='files'||busy||!query||items.length>0
    if(feedback.textContent!==status)feedback.textContent=status
    list.setAttribute('aria-busy',String(busy))
    const allowReference=canReference()
    list.replaceChildren(...items.map((item,i)=>{
      const row=node('div','quick-row');row.id='quick-option-'+i
      row.setAttribute('role','option')
      const copy=node('span','quick-row-copy')
      if(mode==='text')textHit(copy,item)
      else{
        const name=item.rel.split('/').at(-1)
        row.setAttribute('aria-label',item.rel)
        copy.append(node('strong','',name))
        if(name!==item.rel)copy.append(node('small','',item.rel))
      }
      row.append(icon('file'),copy)
      if(allowReference){
        // Pointer shortcut for this row. The named action sits outside the listbox.
        const aside=node('span','quick-aside')
        aside.setAttribute('aria-hidden','true')
        aside.title='并排参考上次保存版'
        aside.append(icon('split'))
        row.append(aside)
      }
      row.onpointerdown=e=>e.preventDefault()
      row.onclick=e=>{if(items===results)select(i,Boolean(e.target.closest('.quick-aside')))}
      return row
    }))
    list.scrollTop=position.scrollTop
    highlight(position.index<0?null:position.index)
  }
  function showFiles(){
    const query=input.value.trim(),paths=files?.paths||[]
    const recent=query?[]:recents(project.id)
    const matches=query?rankNotes(paths,query):recent.length?recent:paths
    const items=matches.slice(0,80).map(rel=>({rel}))
    const section=query?'匹配笔记':recent.length?'最近打开':'项目笔记'
    const loading=!files&&!fileError
    const status=loading?'正在读取文件名…':fileError||quickOpenStatus({
      query,visible:items.length,total:matches.length,truncated:files?.truncated
    })
    paint(items,section,status,loading,matches.length)
  }
  const current=ticket=>ticket===serial&&dialog.open&&getProject()?.id===project.id
  function invalidate(){
    serial++
    clearTimeout(timer)
    if(searching){
      searching=false
      // A delayed or failed cancellation cannot make an old response current.
      Promise.resolve().then(cancelSearch).catch(()=>{})
    }
  }
  async function loadFiles(ticket){
    fileError=''
    showFiles()
    if(files)return
    try{
      const data=await index(project.id)
      if(!current(ticket))return
      files=data
    }catch(e){
      if(!current(ticket))return
      fileError=e.message||'无法读取项目文件名。'
    }
    showFiles()
  }
  async function searchText(ticket,query){
    if(!current(ticket))return
    searching=true
    try{
      const data=await search(project.id,query)
      if(current(ticket))paint(data.items,textScope,quickTextStatus(data),false,data.total)
    }catch(e){
      if(current(ticket))paint([],textScope,e.message||'无法检索笔记原文。')
    }finally{
      if(ticket===serial)searching=false
    }
  }
  function updateText(){
    invalidate()
    const query=input.value.trim(),ticket=serial
    if(composing||!query){
      paint([],textScope,'输入关键词，查找当前项目中的笔记。')
      return
    }
    paint([],textScope,'正在检索原文…',true)
    // A return to a previous result already has a complete query.
    if(resume)return searchText(ticket,query)
    timer=setTimeout(()=>searchText(ticket,query),200)
  }
  async function begin(scope='files',seed){
    const next=supportsText&&scope==='text'?'text':'files'
    if(dialog.open&&(composing||mode===next)){input.focus();return}
    resume=null
    if(!dialog.open){
      const p=getProject()
      if(!p||!allowed())return
      beforeOpen(seed)
      if(last&&last.project!==p.id)remember(null)
      if(last?.mode===next&&(seed===undefined||seed===last.query))resume=last
      project=p;files=null;composing=false;rows=resume?.rows||0
      list.style.setProperty('--quick-rows',rows||2)
      input.value=seed??resume?.query??''
      $('quick-project').textContent=p.name
    }
    mode=next
    const text=mode==='text'
    $('quick-files').setAttribute('aria-pressed',String(!text))
    $('quick-text').setAttribute('aria-pressed',String(text))
    $('quick-title').textContent=text?'搜索 Markdown 原文':'快速打开笔记'
    input.setAttribute('aria-label',text?'搜索 Markdown 原文':'文件名或路径')
    input.placeholder=text?'输入原文关键词…':'输入文件名或路径…'
    if(!dialog.open){
      dialog.showModal()
      input.setAttribute('aria-expanded','true')
    }
    input.focus()
    if(resume)input.select()
    if(text)return updateText()
    invalidate()
    return loadFiles(serial)
  }
  $('quick-scope').hidden=!supportsText
  $('quick-files').onclick=()=>begin()
  $('quick-text').onclick=()=>begin('text')
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    invalidate()
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
  })
  input.addEventListener('compositionstart',()=>{
    composing=true;resume=null
    if(mode==='text')updateText()
  })
  input.addEventListener('compositionend',()=>{
    composing=false
    if(dialog.open)changed()
  })
  function changed(){
    resume=null
    if(last&&!input.value.trim())remember(null)
    if(mode==='files')showFiles()
    else updateText()
  }
  input.addEventListener('input',e=>{
    if(dialog.open&&!e.isComposing&&!composing)changed()
  })
  input.addEventListener('keydown',e=>{
    if(composing||e.isComposing||e.keyCode===229)return
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();highlight(selected+(e.key==='ArrowDown'?1:-1))
    }else if(e.key==='Enter'){
      e.preventDefault();select(selected,e.altKey)
    }
  })
  $('quick-close').onclick=()=>dialog.close()
  function reset(){
    invalidate()
    if(dialog.open)dialog.close()
    resume=null;files=null;results=[]
    remember(null)
    list.replaceChildren()
    input.value=''
  }
  return {begin,reset,isOpen:()=>dialog.open}
}
