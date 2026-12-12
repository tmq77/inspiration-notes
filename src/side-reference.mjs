// A separate reader surface: it does not own or mutate the active editor.
export function mountSideReference({stage,read,render,hasDraft=()=>false}){
  const doc=stage.ownerDocument
  const make=(tag,cls,text)=>{
    const element=doc.createElement(tag)
    if(cls)element.className=cls
    if(text)element.textContent=text
    return element
  }
  const pane=make('aside','side-reference')
  pane.hidden=true
  pane.setAttribute('aria-label','并排参考')
  const heading=make('header','side-reference-head')
  const identity=make('div','side-reference-identity')
  const label=make('p','side-reference-kicker')
  label.setAttribute('role','status')
  const title=make('p','side-reference-title')
  identity.append(label,title)
  const badge=make('span','side-reference-badge','只读')
  const closeButton=make('button','side-reference-close')
  closeButton.type='button'
  closeButton.setAttribute('aria-label','关闭并排参考')
  closeButton.title='关闭并排参考 (Esc)'
  const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg')
  icon.setAttribute('viewBox','0 0 16 16')
  icon.setAttribute('aria-hidden','true')
  const line=doc.createElementNS(icon.namespaceURI,'path')
  line.setAttribute('d','M4.5 4.5l7 7m0-7l-7 7')
  icon.append(line)
  closeButton.append(icon)
  heading.append(identity,badge,closeButton)
  const scroll=make('div','side-reference-scroll')
  scroll.tabIndex=0
  scroll.setAttribute('role','region')
  scroll.setAttribute('aria-label','参考笔记正文')
  pane.append(heading,scroll)
  stage.append(pane)
  let active=null,epoch=0
  const isOpen=()=>active!==null
  const matches=(project,file)=>isOpen()&&active.project.id===project?.id&&active.file===file
  function updateState(){
    if(!active?.ready)return
    const dirty=hasDraft(active.project.id,active.file)
    const message=dirty?'上次保存版 · 有新草稿':'上次保存版'
    if(label.textContent===message)return
    label.textContent=message
    label.classList.toggle('has-draft',dirty)
  }
  const close=({restoreFocus=false}={})=>{
    if(!active)return false
    const returnFocus=active.returnFocus
    epoch++
    active=null
    pane.hidden=true
    stage.classList.remove('has-side-reference')
    title.textContent=''
    title.removeAttribute('title')
    scroll.replaceChildren()
    scroll.scrollTop=0
    scroll.removeAttribute('aria-busy')
    if(restoreFocus&&returnFocus?.isConnected&&!returnFocus.closest('[hidden],[inert]'))returnFocus.focus({preventScroll:true})
    return true
  }
  closeButton.addEventListener('click',()=>close({restoreFocus:true}))
  pane.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||event.defaultPrevented||doc.querySelector('dialog[open]'))return
    event.preventDefault()
    event.stopPropagation()
    close({restoreFocus:true})
  })
  for(const type of ['click','auxclick']){
    pane.addEventListener(type,event=>{
      if(event.target.closest?.('a[href]'))event.preventDefault()
    })
  }
  async function load(project,file,returnFocus,refreshing,scrollTop){
    if(!project?.id||typeof file!=='string'||!file)return false
    const version=++epoch
    active={project,file,returnFocus,ready:false}
    const friendly=file.split('/').at(-1).replace(/\.md$/i,'')
    title.textContent=friendly||file
    title.title=file
    pane.hidden=false
    stage.classList.add('has-side-reference')
    label.textContent=refreshing?'正在更新…':'正在读取…'
    label.classList.remove('has-draft')
    if(!refreshing){
      scroll.replaceChildren()
      scroll.scrollTop=0
    }
    scroll.setAttribute('aria-busy','true')
    try{
      const note=await read(project,file)
      if(version!==epoch)return false
      if(typeof note?.text!=='string')throw new Error('未读到笔记正文')
      const article=make('article','paper side-reference-paper')
      // Keep the old page scrollable while awaiting a save or overlapping refreshes.
      if(refreshing)scrollTop=scroll.scrollTop
      scroll.replaceChildren(article)
      if(note.text.trim())await render(article,note.text,project,file)
      else article.append(make('p','side-reference-status','这篇笔记还没有内容。'))
      if(version!==epoch)return false
      const first=article.firstElementChild
      if(first?.tagName==='H1'&&first.nextElementSibling&&!first.childElementCount&&first.textContent.trim()===friendly){
        first.classList.add('side-reference-duplicate')
      }
      scroll.scrollTop=scrollTop
      // A long page can be temporarily shorter until its images load.
      // Retry only if the reader is still at the clamped position.
      let restored=scroll.scrollTop
      if(restored<scrollTop){
        const restore=()=>{
          if(version!==epoch||restored>=scrollTop||scroll.scrollTop!==restored)return
          scroll.scrollTop=scrollTop
          restored=scroll.scrollTop
        }
        for(const image of article.querySelectorAll('img'))image.addEventListener('load',restore,{once:true})
      }
      active.ready=true
      updateState()
      return true
    }catch{
      if(version!==epoch)return false
      label.textContent='读取失败'
      const unavailable=make('p','side-reference-status','无法读取这篇参考笔记。请检查文件是否仍在原位置。')
      unavailable.setAttribute('role','alert')
      scroll.replaceChildren(unavailable)
      return false
    }finally{
      if(version===epoch)scroll.removeAttribute('aria-busy')
    }
  }
  const open=(project,file,{returnFocus=null,scrollTop=0}={})=>load(project,file,returnFocus,false,scrollTop)
  const refresh=(project,file)=>load(project,file,active.returnFocus,true,scroll.scrollTop)
  const remap=(project,old,next)=>{
    if(!active||active.project.id!==project?.id||!old||!next)return false
    if(active.file!==old&&!active.file.startsWith(old+'/'))return false
    return refresh(project,next+active.file.slice(old.length))
  }
  const reloadIf=(project,paths)=>{
    if(!active||active.project.id!==project?.id)return false
    const changed=paths instanceof Set?paths.has(active.file):paths?.includes(active.file)
    if(!changed)return false
    return refresh(project,active.file)
  }
  return {open,close,isOpen,matches,remap,reloadIf,updateState,element:pane}
}
