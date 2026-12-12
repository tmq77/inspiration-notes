// A single visual hint, shared by the icon buttons. Labels remain on the buttons.
export function mountToolbarTips(toolbar,tip){
  let hovered=null,focused=null,visible=null,dismissed=null,showTimer,hideTimer
  function hide(){
    clearTimeout(showTimer);clearTimeout(hideTimer)
    tip.hidden=true;visible=null
  }
  function update(button){
    if(!button||button===dismissed||!button.getClientRects().length||button.getAttribute('aria-expanded')==='true')return
    if(button.closest('#more-note-panel')&&!button.dataset.tooltip)return
    const text=button.dataset.tooltip||button.getAttribute('aria-label')
    if(!text)return
    tip.textContent=text;tip.hidden=false;visible=button
    const rect=button.getBoundingClientRect(),edge=8,gap=4
    const x=rect.left+(rect.width-tip.offsetWidth)/2
    tip.style.left=Math.max(edge,Math.min(x,document.documentElement.clientWidth-tip.offsetWidth-edge))+'px'
    tip.style.top=(rect.bottom+gap+tip.offsetHeight<=window.innerHeight-edge?rect.bottom+gap:Math.max(edge,rect.top-tip.offsetHeight-gap))+'px'
  }
  function enter(button,delay){
    clearTimeout(hideTimer);clearTimeout(showTimer)
    if(visible&&visible!==button)hide()
    if(button===dismissed)return
    if(delay)showTimer=setTimeout(()=>update(button),delay)
    else update(button)
  }
  function leave(){
    clearTimeout(showTimer);clearTimeout(hideTimer)
    hideTimer=setTimeout(()=>{
      if(tip.matches(':hover'))return
      if(!hovered&&!focused)hide()
      else if(!hovered&&visible!==focused){hide();update(focused)}
    },150)
  }
  for(const button of toolbar.querySelectorAll('button[data-icon]')){
    button.addEventListener('pointerenter',event=>{
      if(event.pointerType==='touch')return
      if(dismissed===button&&focused!==button)dismissed=null
      hovered=button;enter(button,visible?0:300)
    })
    button.addEventListener('pointerleave',()=>{
      if(hovered===button)hovered=null
      if(dismissed===button&&focused!==button)dismissed=null
      leave()
    })
    button.addEventListener('focus',()=>{
      if(!button.matches(':focus-visible'))return
      focused=button;enter(button,0)
    })
    button.addEventListener('blur',()=>{
      if(focused===button)focused=null
      if(dismissed===button&&hovered!==button)dismissed=null
      if(hovered!==button)leave()
    })
    button.addEventListener('click',()=>{dismissed=button;hide()})
  }
  tip.addEventListener('pointerenter',()=>clearTimeout(hideTimer))
  tip.addEventListener('pointerleave',leave)
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||tip.hidden)return
    dismissed=visible;hide()
    if(event.target.closest?.('#more-note-panel,#editor-mode-panel'))return
    event.preventDefault();event.stopPropagation()
  },true)
  window.addEventListener('pointerdown',()=>{dismissed=visible||hovered||focused;hide()},true)
  window.addEventListener('resize',hide)
  window.addEventListener('blur',()=>{hovered=focused=dismissed=null;hide()})
  new MutationObserver(()=>{if(toolbar.hidden)hide()}).observe(toolbar,{attributeFilter:['hidden']})
}
