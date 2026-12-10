import {icon} from './icons.mjs'
import {sidebarFolderPreview,sidebarNotePreview,sidebarPreviewPosition} from './focus-sidebar-model.mjs'
import './focus-sidebar.css'

export function mountFocusSidebar({root=document,scope,blocked=()=>false,read,list}){
  const app=root.querySelector('.window'),sidebar=app?.querySelector(':scope > .sidebar')
  if(!sidebar)return {close(){},isOpen:()=>false}
  const view=root.defaultView,toolbar=root.createElement('button'),card=root.createElement('aside')
  toolbar.type='button'
  toolbar.className='focus-sidebar-launcher'
  toolbar.setAttribute('aria-label','临时显示项目目录')
  toolbar.setAttribute('aria-keyshortcuts','Control+\\ Meta+\\')
  toolbar.setAttribute('aria-expanded','false')
  toolbar.title='临时显示项目目录（Ctrl+\\ / ⌘\\）'
  sidebar.id ||= 'focus-project-sidebar'
  toolbar.setAttribute('aria-controls',sidebar.id)
  toolbar.append(icon('right'))
  card.className='focus-sidebar-preview'
  card.id='focus-sidebar-preview'
  card.setAttribute('role','tooltip')
  card.hidden=true
  app.append(toolbar,card)
  const outsideMenu=()=>root.querySelector('#tree-menu:not([hidden])')
  const menusOpen=()=>Boolean(outsideMenu()||sidebar.querySelector('#project-menu:not([hidden]),#side-tools-panel:not([hidden])'))
  const focused=()=>app.dataset.focusMode==='true'
  const opened=()=>app.dataset.focusSidebar==='open'
  let openTimer,closeTimer,previewTimer,active,serial=0,keyboard=false,returnFocus=null,over=false,overCard=false,x=Infinity,lastProject=scope()
  function clearPreview(){
    clearTimeout(previewTimer);serial++
    if(active?.getAttribute('aria-describedby')===card.id)active.removeAttribute('aria-describedby')
    active=null;card.hidden=true;overCard=false
  }
  function close(restore=false){
    clearTimeout(openTimer);openTimer=undefined
    clearTimeout(closeTimer);closeTimer=undefined
    clearPreview()
    if(!opened())return
    const original=returnFocus
    const mustRestore=restore||sidebar.contains(root.activeElement)
    delete app.dataset.focusSidebar
    toolbar.setAttribute('aria-expanded','false')
    keyboard=false;returnFocus=null;over=false;overCard=false
    if(mustRestore){
      const target=original?.isConnected&&!sidebar.contains(original)&&original!==root.body?original:
        focused()?toolbar:root.getElementById('focus-toggle')
      target?.focus({preventScroll:true})
    }
  }
  function open(byKeyboard){
    clearTimeout(openTimer);openTimer=undefined
    if(!focused()||blocked())return false
    if(!opened()){
      returnFocus=root.activeElement
      app.dataset.focusSidebar='open'
      toolbar.setAttribute('aria-expanded','true')
    }
    if(byKeyboard){
      keyboard=true
      ;(sidebar.querySelector('#tree-files button[aria-current="true"],#tree-files button')??sidebar.querySelector('#project-head'))?.focus({preventScroll:true})
    }
    return true
  }
  function checkDismiss(){
    clearTimeout(closeTimer);closeTimer=undefined
    if(opened()&&!over&&!overCard&&x>12)
      closeTimer=setTimeout(()=>{
        closeTimer=undefined
        if(over||overCard||x<=12||menusOpen())return
        if(!keyboard&&!sidebar.contains(root.activeElement?.closest?.('input,textarea,select')))close()
        else if(root.activeElement!==active)clearPreview()
      },185)
  }
  function updatePosition(){
    if(card.hidden||!active)return
    const {left,top,width}=sidebarPreviewPosition({right:sidebar.getBoundingClientRect().right,top:active.getBoundingClientRect().top},view.innerWidth,view.innerHeight)
    Object.assign(card.style,{left:left+'px',top:top+'px',width:width+'px'})
  }
  function setPreview(row){
    if(row===active)return
    clearPreview()
    const id=scope(),path=row?.dataset.projectPinPath||row?.title
    if(!row||!id||!path||!opened()||blocked()||menusOpen())return
    const type=row.dataset.peekType||(row.hasAttribute('aria-expanded')?'dir':row.hasAttribute('data-matching-note')||/\.md$/i.test(path)?'file':'dir')
    const folder=type==='dir'
    if(!(folder?list:read))return
    const ticket=serial
    active=row
    previewTimer=setTimeout(async()=>{
      let preview
      try{
        const data=await (folder?list:read)(id,path)
        preview=folder?sidebarFolderPreview(data):sidebarNotePreview(data?.text)
      }catch{return}
      if(ticket!==serial||scope()!==id||!opened()||blocked()||menusOpen()||!row.isConnected)return
      const tag=root.createElement('small'),heading=root.createElement('strong'),sample=root.createElement('div')
      tag.textContent=folder?'目录预览':'笔记预览'
      heading.textContent=preview.title||row.querySelector('.tree-label')?.textContent||path.split('/').at(-1)
      for(const line of preview.lines.length?preview.lines:[folder?'没有直接子项':'没有可预览的开头']){
        const el=root.createElement('div');el.textContent=line;sample.append(el)
      }
      card.replaceChildren(tag,heading,sample)
      card.hidden=false;updatePosition()
      if(!row.hasAttribute('aria-describedby'))row.setAttribute('aria-describedby',card.id)
    },280)
  }
  const rowOf=el=>el?.closest?.('#tree-files button.row,.project-identity-pin-row[data-project-pin-path]')
  toolbar.onclick=()=>opened()?close(true):open(true)
  root.addEventListener('pointermove',e=>{
    if(!focused()||e.pointerType==='touch')return
    x=e.clientX
    if(x<=8){
      if(!opened()&&!openTimer&&!blocked())openTimer=setTimeout(()=>open(false),155)
      clearTimeout(closeTimer);closeTimer=undefined
    }else{
      clearTimeout(openTimer);openTimer=undefined
      if(opened()&&!over&&closeTimer===undefined)checkDismiss()
    }
  },{passive:true})
  root.addEventListener('pointerdown',e=>{
    if(!opened()||sidebar.contains(e.target)||toolbar.contains(e.target)||card.contains(e.target)||outsideMenu()?.contains(e.target)||blocked())return
    close(false)
  },true)
  view.addEventListener('keydown',e=>{
    if(!focused()||e.isComposing||e.defaultPrevented||blocked())return
    if(e.key==='Escape'&&opened()&&!menusOpen()){
      e.preventDefault();e.stopImmediatePropagation();close(true)
    }else if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&!e.repeat&&(e.code==='Backslash'||e.key==='\\')){
      e.preventDefault();e.stopImmediatePropagation()
      if(opened())close(true);else open(true)
    }
  },true)
  sidebar.addEventListener('pointerenter',()=>{over=true;clearTimeout(closeTimer);closeTimer=undefined})
  sidebar.addEventListener('pointerleave',()=>{over=false;checkDismiss()})
  card.addEventListener('pointerenter',()=>{overCard=true;clearTimeout(closeTimer);closeTimer=undefined})
  card.addEventListener('pointerleave',()=>{overCard=false;checkDismiss()})
  sidebar.addEventListener('pointerover',e=>{if(opened()&&e.pointerType!=='touch')setPreview(rowOf(e.target))})
  sidebar.addEventListener('focusin',e=>{if(opened())setPreview(rowOf(e.target))})
  sidebar.addEventListener('focusout',e=>{
    if(opened()&&keyboard&&!sidebar.contains(e.relatedTarget)&&!toolbar.contains(e.relatedTarget)&&!outsideMenu()?.contains(e.relatedTarget)&&!blocked()){
      if(e.relatedTarget)close(false)
    }
  })
  sidebar.addEventListener('contextmenu',clearPreview)
  sidebar.addEventListener('scroll',clearPreview,true)
  sidebar.addEventListener('click',e=>{
    const row=rowOf(e.target)
    if(opened()&&row&&(row.dataset.projectPinPath||row.dataset.peekType==='file'||row.dataset.peekType==='note'||
      (!row.dataset.peekType&&!row.hasAttribute('aria-expanded')&&/\.md$/i.test(row.title)))){
      clearPreview()
      // Let the existing note-open handler run first; focus returns to its editor when ready.
      setTimeout(()=>close(false),0)
    }else clearPreview()
  })
  view.addEventListener('resize',updatePosition)
  new MutationObserver(()=>{
    const project=scope()
    if(!focused()||lastProject!==project)close(false)
    else if(active&&!active.isConnected)clearPreview()
    lastProject=project
  }).observe(app,{attributes:true,attributeFilter:['data-focus-mode'],subtree:false})
  const tree=sidebar.querySelector('#tree')
  new MutationObserver(()=>{
    if(scope()!==lastProject){lastProject=scope();if(opened())close(false)}
    else if(active&&!active.isConnected)clearPreview()
  }).observe(tree,{childList:true,subtree:true})
  return {close,isOpen:opened}
}
