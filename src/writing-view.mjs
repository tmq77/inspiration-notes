import { icon } from './icons.mjs'
import { ViewPreference,minSplit,maxSplit,paperWidths,splitRatio } from './writing-view-model.mjs'
export function createWritingView({$,root,preserve}){
  let storage
  try{storage=window.localStorage}catch{}
  const prefs=new ViewPreference(storage)
  const app=root.querySelector('.window'),toggle=$('focus-toggle'),width=$('width-trigger'),menu=$('width-menu')
  const sidebarToggle=$('sidebar-toggle')
  let focused=false
  function paintWidth(id){
    app.dataset.paperWidth=id
    width.dataset.tooltip='正文宽度：'+paperWidths[id]
    width.setAttribute('aria-description','当前：'+paperWidths[id])
    for(const b of menu.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.width===id))
  }
  function closeMenu(returnFocus=false){
    menu.hidden=true;width.setAttribute('aria-expanded','false')
    if(returnFocus)width.focus({preventScroll:true})
  }
  function choose(id){
    if(prefs.current.width!==id)preserve(()=>{
      prefs.save({...prefs.current,width:id});paintWidth(id)
    },{source:false})
    closeMenu(true)
  }
  for(const [id,label] of Object.entries(paperWidths)){
    const b=document.createElement('button'),text=document.createElement('span')
    b.type='button';b.dataset.width=id;text.textContent=label;b.append(text,icon('check'))
    b.onclick=()=>choose(id);menu.append(b)
  }
  paintWidth(prefs.current.width)
  width.onclick=()=>{
    if(!menu.hidden){closeMenu();return}
    menu.hidden=false;width.setAttribute('aria-expanded','true')
    menu.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
  }
  menu.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenu(true);return}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();const rows=[...menu.querySelectorAll('button')],i=rows.indexOf(document.activeElement)
      rows[(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length]?.focus()
    }
  })
  menu.parentElement.addEventListener('focusout',e=>{
    if(!menu.hidden&&e.relatedTarget&&!menu.parentElement.contains(e.relatedTarget))closeMenu()
  })
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.parentElement.contains(e.target))closeMenu()})
  function setFocus(on,{moveFocus=false}={}){
    if(focused===on)return
    focused=on
    preserve(()=>{
      app.dataset.focusMode=String(on)
      sidebarToggle.setAttribute('aria-expanded',String(!on))
      sidebarToggle.setAttribute('aria-label',on?'展开侧栏':'收起侧栏')
      sidebarToggle.title=on?'展开侧栏，退出专注（Esc）':'收起侧栏，进入专注'
      toggle.setAttribute('aria-pressed',String(on))
      const label=on?'退出专注':'专注'
      toggle.setAttribute('aria-label',label)
    })
    if(moveFocus)(toggle.getClientRects().length?toggle:sidebarToggle).focus({preventScroll:true})
  }
  toggle.onclick=()=>setFocus(!focused)
  // Keep the insertion point in the editor when toggling with the mouse.
  sidebarToggle.onmousedown=event=>event.preventDefault()
  sidebarToggle.onclick=()=>setFocus(!focused)
  function connectSplit(container,handle){
    let ratio=prefs.current.ratio,drag=null
    function paint(n){
      ratio=n
      container.style.setProperty('--split-left',n+'fr')
      container.style.setProperty('--split-right',(100-n)+'fr')
      handle.setAttribute('aria-valuenow',String(n))
      handle.setAttribute('aria-valuetext','原文 '+n+'%，预览 '+(100-n)+'%')
    }
    function update(n){
      const next=splitRatio(n)
      if(next!==ratio&&container.isConnected&&handle.isConnected)preserve(()=>paint(next))
    }
    const commit=()=>prefs.save({...prefs.current,ratio})
    function usingPointer(e){
      const rect=container.getBoundingClientRect(),width=handle.getBoundingClientRect().width
      if(rect.width>width)update((e.clientX-rect.left-width/2)/(rect.width-width)*100)
    }
    handle.setAttribute('aria-valuemin',String(minSplit))
    handle.setAttribute('aria-valuemax',String(maxSplit));paint(ratio)
    handle.addEventListener('pointerdown',e=>{
      if(e.button!==0||drag!==null)return
      e.preventDefault();drag=e.pointerId;handle.focus({preventScroll:true})
      handle.setPointerCapture(drag);container.dataset.resizing='true'
    })
    handle.addEventListener('pointermove',e=>{if(e.pointerId===drag)usingPointer(e)})
    function finish(e){
      if(e.pointerId!==drag)return
      if(e.type==='pointerup')usingPointer(e)
      drag=null;delete container.dataset.resizing;commit()
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(event,finish)
    handle.addEventListener('dblclick',()=>{update(50);commit()})
    handle.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      const next={ArrowLeft:ratio-3,ArrowRight:ratio+3,Home:minSplit,End:maxSplit}[e.key]
      if(next===undefined)return
      e.preventDefault();update(next);commit()
    })
  }
  return {get focused(){return focused},connectSplit,setFocus,closeMenu}
}
