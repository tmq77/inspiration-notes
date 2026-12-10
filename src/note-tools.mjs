// Anchored to the fixed-width action group, independently of the scrollable tabs.
export function mountNoteTools(doc){
  const trigger=doc.getElementById('more-note-tools')
  const panel=doc.getElementById('more-note-panel')
  const followOns='#format-menu,#paragraph-menu,#doc-action-tip'
  function close({returnFocus=false}={}){
    if(panel.hidden)return
    panel.hidden=true
    trigger.setAttribute('aria-expanded','false')
    if(returnFocus)trigger.focus({preventScroll:true})
  }
  function open(){
    panel.hidden=false
    trigger.setAttribute('aria-expanded','true')
  }
  trigger.addEventListener('click',()=>panel.hidden?open():close())
  doc.addEventListener('pointerdown',event=>{
    const target=event.target
    if(panel.hidden||panel.contains(target)||trigger.contains(target)||target.closest?.(followOns))return
    close()
  })
  doc.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.key!=='Escape'||panel.hidden||event.target.closest?.('dialog[open],#paragraph-menu,#format-menu'))return
    if(!panel.contains(event.target)&&event.target!==trigger)return
    event.preventDefault();event.stopPropagation();close({returnFocus:true})
  })
  panel.addEventListener('click',event=>{
    const action=event.target.closest?.('button')
    if(!action||action.matches('#format,#paragraph-button')||action.closest('.width-control'))return
    close({returnFocus:panel.contains(doc.activeElement)})
  })
  return {close}
}
