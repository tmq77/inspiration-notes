import {icon} from './icons.mjs'
import {parseNoteDestination} from './note-navigation.mjs'
import {readerPage,chooseReadingTarget} from './note-reader-model.mjs'
import './note-reader.css'

const el=(tag,cl='',text='')=>{
  const node=document.createElement(tag)
  if(cl)node.className=cl
  if(text)node.textContent=text
  return node
}
const control=(label,glyph,cl='')=>{
  const button=el('button',cl);button.type='button'
  button.setAttribute('aria-label',label);button.title=label
  if(glyph)button.append(icon(glyph))
  button.append(el('span','',label))
  return button
}
const web=/^https?:\/\//i
const localImage=value=>typeof value==='string'&&value.length<=4096&&!/^(?:[a-z][a-z\d+.-]*:|[\/#\\])|[?#]/i.test(value)
const imageUrl=/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=]+$/i

export function mountNoteReader({api,renderMarkdown,readProjectNote,readProjectImage,openWebLink,onIntake,canIntake=()=>true,paperMode,notice}){
  const dialog=el('dialog','note-reader'),head=el('header','nr-head'),identity=el('div','nr-identity')
  const title=el('h2','nr-title','纯阅读'),subtitle=el('p','nr-subtitle'),toolbar=el('div','nr-actions')
  title.id='note-reader-title';dialog.setAttribute('aria-labelledby',title.id)
  const previous=control('返回上一处','left'),outlineBtn=control('大纲','outline'),intake=control('收录到项目','file-plus','nr-intake')
  const closeBtn=control('关闭阅读','close','nr-close'),newFile=control('打开文件','folder-open'),clear=control('清空记录','close')
  outlineBtn.setAttribute('aria-expanded','false')
  identity.append(subtitle,title);toolbar.append(previous,outlineBtn,intake,newFile,clear,closeBtn);head.append(identity,toolbar)
  const body=el('div','nr-body'),outline=el('nav','nr-outline'),scroll=el('div','nr-scroll'),paper=el('article','paper nr-paper')
  outline.setAttribute('aria-label','阅读大纲');outline.id='note-reader-outline';outlineBtn.setAttribute('aria-controls',outline.id)
  scroll.append(paper);body.append(outline,scroll)
  const recentList=el('div','nr-recents'),status=el('p','nr-status')
  status.setAttribute('role','status');status.hidden=true
  const footer=el('footer','nr-pages'),before=control('上一页','left'),after=control('下一页','right'),pageInfo=el('span')
  footer.append(before,pageInfo,after)
  dialog.append(head,status,body,footer,recentList)
  const imageBox=el('dialog','nr-image'),imageHead=el('header','nr-head'),imageTitle=el('h2','nr-title','查看原图')
  imageTitle.id='note-reader-image-title';imageBox.setAttribute('aria-labelledby',imageTitle.id)
  const imageBack=control('返回正文','close','nr-close'),imageStage=el('div','nr-image-stage'),image=el('img')
  imageStage.append(image);imageHead.append(imageTitle,imageBack);imageBox.append(imageHead,imageStage)
  document.body.append(dialog,imageBox)
  let state=null,opener=null,callback=null,epoch=0,showOutline=false,trail=[],assets=null,embeddedWatch=null,lastImage=null,operation=0
  const tell=message=>{
    status.textContent=message??'';status.hidden=!message
  }
  function error(e){return e?.message||'无法打开该笔记。'}
  function task(op){return Promise.resolve().then(op)}
  function shell(trigger){
    if(dialog.open)return
    opener=trigger??document.activeElement
    dialog.showModal()
    closeBtn.focus({preventScroll:true})
  }
  function displayOutline(on){
    showOutline=on
    outlineBtn.setAttribute('aria-expanded',String(on));outline.hidden=!on||!outline.children.length
    body.classList.toggle('nr-has-outline',!outline.hidden)
  }
  function paintChrome(record){
    const reading=Boolean(record)
    const mode=record?.projectId&&!record.id?paperMode?.(record.projectId):null
    if(mode)dialog.dataset.projectPaper=mode
    else delete dialog.dataset.projectPaper
    body.hidden=!reading;recentList.hidden=reading
    previous.hidden=!reading||!trail.length
    outlineBtn.hidden=!reading
    intake.hidden=!record?.id||!onIntake
    intake.disabled=!canIntake()
    intake.title=intake.disabled?'请先打开要收录的项目':'收录到项目'
    newFile.hidden=reading;clear.hidden=reading
    closeBtn.setAttribute('aria-label',reading?'关闭阅读':'关闭最近打开')
    closeBtn.title=closeBtn.getAttribute('aria-label')
    if(reading){
      title.textContent=record.name
      subtitle.textContent=record.id?['临时阅读',record.folder].filter(Boolean).join(' · '):[record.label,'纯阅读'].filter(Boolean).join(' · ')
    }else{
      title.textContent='最近临时打开';subtitle.textContent='外部 Markdown'
    }
  }
  function jump(target){
    if(!target)return false
    const r=target.getBoundingClientRect(),s=scroll.getBoundingClientRect()
    scroll.scrollTop+=r.top-s.top-20
    return true
  }
  function jumpFragment(raw){
    let id
    try{id=decodeURIComponent(raw)}catch{return false}
    return jump(chooseReadingTarget([...paper.querySelectorAll('[id],[data-note-heading]')],id))
  }
  function paintOutline(){
    outline.replaceChildren()
    const headings=[...paper.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h=>!h.closest('blockquote,.note-transclusion'))
    for(const h of headings.slice(0,160)){
      const b=el('button','nr-heading',h.textContent?.trim().slice(0,140)||'无标题');b.type='button'
      b.style.setProperty('--nr-depth',String(Math.max(0,Number(h.tagName[1])-1)))
      b.onclick=()=>jump(h);outline.append(b)
    }
    outlineBtn.disabled=!outline.children.length
    displayOutline(showOutline)
  }
  function showImage(source,trigger){
    if(!source||!imageUrl.test(source.src))return
    lastImage=trigger
    image.src=source.src;image.alt=source.alt
    imageTitle.textContent=source.alt||'查看原图'
    imageBox.showModal();imageBack.focus({preventScroll:true})
  }
  function replaceImage(img,message){
    const label=el('span','nr-image-unavailable',[img.alt,message].filter(Boolean).join(' · '))
    img.replaceWith(label)
  }
  const imageControls=new WeakSet()
  function wireImage(img){
    if(imageControls.has(img)||!imageUrl.test(img.src))return
    imageControls.add(img)
    const linked=img.closest('a[href]')
    if(!linked){
      img.tabIndex=0;img.setAttribute('role','button')
      img.setAttribute('aria-label','查看原图'+(img.alt?'：'+img.alt:''))
      img.addEventListener('click',()=>showImage(img,img))
      img.addEventListener('keydown',e=>{
        if(!['Enter',' '].includes(e.key))return
        e.preventDefault();showImage(img,img)
      })
    }else{
      // Keep the original image link navigable.
      const button=control('查看原图',null,'nr-img-link');button.onclick=()=>showImage(img,button);linked.after(button)
    }
  }
  function watchEmbeddedImages(revision){
    embeddedWatch?.disconnect()
    const walk=node=>{
      if(!(node instanceof Element))return
      if(node.matches('img[data-note-image]')&&node.closest('.note-transclusion'))wireImage(node)
      else for(const img of node.querySelectorAll('.note-transclusion img[data-note-image], .note-transclusion-body img[data-note-image]')){
        if(!localImage(img.dataset.noteImage))replaceImage(img,'未加载外部图片')
        else wireImage(img)
      }
    }
    embeddedWatch=new MutationObserver(changes=>{
      if(epoch!==revision||!dialog.open)return
      for(const change of changes){
        if(change.type==='attributes')walk(change.target)
        else for(const node of change.addedNodes)walk(node)
      }
    })
    embeddedWatch.observe(paper,{subtree:true,childList:true,attributes:true,attributeFilter:['src']})
  }
  function decorateImages(record,revision){
    assets?.disconnect()
    const images=[...paper.querySelectorAll('img[data-note-image]')].filter(img=>!img.closest('.note-transclusion'))
    const pending=[]
    const io=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting){io.unobserve(e.target);pending.push(e.target)}
      void drain()
    },{root:scroll,rootMargin:'160px'}):null
    assets=io
    let running=0
    async function drain(){
      if(revision!==epoch||!dialog.open)return
      while(running<2&&pending.length){
        const img=pending.shift(),ref=img.dataset.noteImage
        if(!localImage(ref))continue
        running++
        void task(()=>record.id?api('readerImage',record.id,ref):readProjectImage(record.projectId,record.path,ref))
          .then(data=>{
            if(revision!==epoch||!dialog.open||!img.isConnected)return
            if(!imageUrl.test(data)){replaceImage(img,'本地图片不可用');return}
            img.src=data;img.decoding='async'
            wireImage(img)
          }).catch(()=>{
            if(revision===epoch&&img.isConnected)replaceImage(img,'本地图片不可用')
          }).finally(()=>{running--;void drain()})
      }
    }
    let requests=0
    for(const img of images){
      img.removeAttribute('src')
      if(!localImage(img.dataset.noteImage)){replaceImage(img,'未加载外部图片');continue}
      if(++requests>180){replaceImage(img,'当前预览的加载数量已达上限');continue}
      if(io)io.observe(img)
      else pending.push(img)
    }
    if(!io)void drain()
  }
  function render(offset=0,{heading='',scrollTop=0}={}){
    if(!state)return
    const record=state,revision=++epoch
    const part=readerPage(record.text,offset)
    state={...state,start:part.start,end:part.end}
    paintChrome(state);tell('')
    paper.replaceChildren()
    if(part.text)renderMarkdown(paper,part.text,record)
    else paper.append(el('p','nr-empty','这篇笔记还没有正文。'))
    footer.hidden=part.start===0&&part.end>=record.text.length
    before.disabled=pageStarts.length<2
    after.disabled=part.end>=record.text.length
    pageInfo.textContent='第 '+pageStarts.length+' 段 · 大文档分段阅读'
    paintOutline();scroll.scrollTop=scrollTop
    decorateImages(record,revision)
    watchEmbeddedImages(revision)
    if(heading&&!jumpFragment(heading))tell('未能在当前正文中定位该标题。')
  }
  let pageStarts=[0]
  function saveTrail(){
    if(!state)return
    if(trail.length>=24)trail.shift()
    trail.push({state,pageStarts:[...pageStarts],scrollTop:scroll.scrollTop})
  }
  function push(record){
    saveTrail();pageStarts=[0];state=record
    render(0,{heading:encodeURIComponent(record.heading||'')})
  }
  function showExternal(record,trigger){
    if(!record||typeof record.id!=='string'||typeof record.text!=='string')return false
    operation++
    if(!dialog.open){trail=[];callback=null}
    shell(trigger)
    state=record;trail=[];pageStarts=[0];render(0,{heading:encodeURIComponent(record.heading||'')})
    closeBtn.focus({preventScroll:true})
    return true
  }
  function openProject(record){
    if(!record||typeof record.text!=='string'||!record.path||!record.projectId)return false
    operation++;callback=record.onClose??null
    shell(record.trigger)
    state=record;trail=[];pageStarts=[0];render(0)
    return true
  }
  async function pick(trigger){
    const source=trigger??document.activeElement
    const token=++operation
    try{
      const record=await api('readerPick')
      if(token===operation&&record)showExternal(record,source)
    }catch(e){if(dialog.open)tell(error(e));else notice?.(error(e))}
  }
  function listMessage(message){
    recentList.replaceChildren(el('p','nr-empty',message))
  }
  async function recent(trigger){
    const token=++operation
    epoch++;assets?.disconnect();embeddedWatch?.disconnect();state=null;trail=[];pageStarts=[0];callback=null
    shell(trigger);paintChrome(null);footer.hidden=true;clear.disabled=true
    tell('');listMessage('正在读取打开记录…')
    try{
      const items=await api('readerRecent')
      if(token!==operation||!dialog.open)return
      recentList.replaceChildren()
      clear.disabled=!items.length
      if(!items.length){listMessage('还没有临时打开的笔记。');return}
      for(const row of items){
        const b=el('button','nr-recent')
        b.type='button';b.disabled=!row.available
        b.append(icon('file'),el('strong','',row.name),el('span','',row.available?row.folder:'文件不可用'))
        b.title=row.available?row.name+' · '+row.folder:'文件已移走、无法访问或超出大小限制'
        b.onclick=async()=>{
          const ticket=++operation
          try{const doc=await api('readerReopen',row.id);if(ticket===operation&&dialog.open)showExternal(doc)}
          catch(e){if(ticket===operation){b.disabled=true;b.lastElementChild.textContent='文件不可用';tell(error(e))}}
        }
        recentList.append(b)
      }
    }catch(e){if(token===operation){listMessage('无法读取最近打开记录。');tell(error(e))}}
  }
  async function openLink(href){
    if(!href||!state)return
    if(web.test(href)){
      try{await openWebLink(href)}catch(e){tell(error(e))}
      return
    }
    const from=state,token=++operation
    if(href.startsWith('#')){
      if(jumpFragment(href.slice(1)))tell('')
      else tell('未能在当前正文中定位该标题。')
      return
    }
    try{
      let record
      if(from.id)record=await api('readerFollow',from.id,href)
      else{
        const next=parseNoteDestination(from.path,href)
        if(!next){tell('这里只能打开当前项目内的 Markdown 链接。');return}
        if(next.file===from.path){if(next.heading&&!jumpFragment(encodeURIComponent(next.heading)))tell('标题已失效。');return}
        const result=await readProjectNote(from.projectId,next.file)
        record={name:next.file.split('/').at(-1),path:result.rel??next.file,text:result.text,heading:next.heading,projectId:from.projectId,label:from.label}
      }
      if(token===operation&&state===from&&dialog.open)push(record)
    }catch(e){if(token===operation&&dialog.open)tell(error(e))}
  }
  paper.addEventListener('click',event=>{
    const a=event.target instanceof Element&&event.target.closest('a[href]')
    if(!a||!paper.contains(a))return
    event.preventDefault();void openLink(a.getAttribute('href'))
  })
  outlineBtn.onclick=()=>displayOutline(!showOutline)
  before.onclick=()=>{if(pageStarts.length>1){pageStarts.pop();render(pageStarts.at(-1))}}
  after.onclick=()=>{
    if(state&&state.end<state.text.length){pageStarts.push(state.end);render(state.end)}
  }
  previous.onclick=()=>{
    const prior=trail.pop()
    if(!prior)return
    operation++;state=prior.state;pageStarts=prior.pageStarts
    render(state.start,{scrollTop:prior.scrollTop})
  }
  newFile.onclick=()=>void pick()
  clear.onclick=async()=>{
    clear.disabled=true
    try{await api('readerClear');if(dialog.open&&!state)await recent()}
    catch(e){if(dialog.open){tell(error(e));clear.disabled=false}}
  }
  intake.onclick=async()=>{
    if(!state?.id||!canIntake())return
    const old=state
    intake.disabled=true
    try{
      // Close before opening the app's intake dialog, preserving keyboard focus semantics.
      // A cancelled read or changed document invalidates this operation in the caller.
      close()
      await onIntake(old.id)
    }catch(e){notice?.(error(e))}
    finally{intake.disabled=false}
  }
  function cleanup(){
    epoch++;operation++;assets?.disconnect();embeddedWatch?.disconnect();assets=embeddedWatch=null;state=null;trail=[];pageStarts=[0]
    paper.replaceChildren();recentList.replaceChildren()
    const restore=opener,done=callback
    opener=callback=null
    queueMicrotask(()=>{if(!dialog.open&&restore?.isConnected)restore.focus({preventScroll:true});done?.()})
  }
  function close(){
    if(imageBox.open)imageBox.close()
    if(dialog.open)dialog.close()
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)cleanup()})
  dialog.addEventListener('cancel',event=>{event.preventDefault();close()})
  closeBtn.onclick=close
  imageBack.onclick=()=>imageBox.close()
  imageBox.addEventListener('close',()=>{
    image.removeAttribute('src')
    if(lastImage?.isConnected&&dialog.open)lastImage.focus({preventScroll:true})
    lastImage=null
  })
  for(const box of [dialog,imageBox])box.addEventListener('keydown',e=>{
    if(!e.isComposing&&e.key==='Escape'){e.preventDefault();e.stopPropagation();box===imageBox?imageBox.close():close()}
    else if((e.ctrlKey||e.metaKey)&&['s','n','w','tab','p',',','f'].includes(e.key.toLowerCase())){e.preventDefault();e.stopPropagation()}
  })
  return {pick,recent,showExternal,openProject,close,isOpen:()=>dialog.open}
}
