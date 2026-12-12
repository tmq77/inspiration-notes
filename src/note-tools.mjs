function moveFocus(panel,key){
  const rows=[...panel.querySelectorAll('button:enabled')].filter(item=>item.getClientRects().length)
  if(!rows.length)return
  const index=rows.indexOf(panel.ownerDocument.activeElement)
  let next
  if(key==='Home')next=0
  else if(key==='End'||index<0&&key==='ArrowUp')next=rows.length-1
  else next=(index+(key==='ArrowDown'?1:-1)+rows.length)%rows.length
  rows[next].focus()
}

// Anchored to the action group, independently of the scrollable tabs.
export function mountNoteTools(doc,{selectMode}){
  const trigger=doc.getElementById('more-note-tools')
  const panel=doc.getElementById('more-note-panel')
  const mode=doc.getElementById('editor-mode'),modes=doc.getElementById('editor-mode-panel')
  const label=doc.getElementById('editor-mode-label'),split=doc.getElementById('split')
  const choices=[...modes.querySelectorAll('[data-mode]')]
  const followOns='#format-menu,#paragraph-menu,#doc-action-tip'
  function updateMode({mode:current,canSwitchMode,canToggleSource}){
    const modeDisabled=!(canSwitchMode||canToggleSource)
    const switchDisabled=!canSwitchMode
    if(mode.disabled!==modeDisabled)mode.disabled=modeDisabled
    if(split.disabled!==switchDisabled)split.disabled=switchDisabled
    for(const item of choices){
      const disabled=item.dataset.mode==='visual'?switchDisabled:modeDisabled
      if(item.disabled!==disabled)item.disabled=disabled
    }
    if(modeDisabled&&!modes.hidden)close()
    if(current===mode.dataset.current)return
    mode.dataset.current=current
    split.setAttribute('aria-pressed',String(current==='split'))
    for(const item of choices){
      const active=item.dataset.mode===current
      item.setAttribute('aria-checked',String(active))
      if(active){
        label.textContent=item.getAttribute('aria-label')
        mode.setAttribute('aria-label','编辑模式：'+label.textContent)
      }
    }
  }
  function close({returnFocus=false}={}){
    for(const [button,menu] of [[trigger,panel],[mode,modes]]){
      if(menu.hidden)continue
      menu.hidden=true
      button.setAttribute('aria-expanded','false')
      if(returnFocus)button.focus({preventScroll:true})
    }
  }
  function open(button,menu){
    close()
    menu.hidden=false
    button.setAttribute('aria-expanded','true')
    if(menu===modes)menu.querySelector('[aria-checked=true]:enabled')?.focus({preventScroll:true})
  }
  for(const [button,menu] of [[trigger,panel],[mode,modes]]){
    button.addEventListener('click',()=>menu.hidden?open(button,menu):close())
    button.addEventListener('keydown',event=>{
      if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return
      event.preventDefault()
      if(menu.hidden)open(button,menu)
      if(menu!==modes)moveFocus(menu,event.key)
    })
    menu.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.target.closest('.width-menu'))return
      if(event.key==='Tab'&&menu===modes){close({returnFocus:true});return}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return
      event.preventDefault()
      moveFocus(menu,event.key)
    })
  }
  modes.addEventListener('click',event=>{
    const item=event.target.closest('[data-mode]')
    if(!item||item.disabled)return
    close({returnFocus:true})
    if(item.dataset.mode!==mode.dataset.current)void selectMode(item.dataset.mode)
  })
  function closeOutside({target}){
    if(!modes.hidden&&!modes.contains(target)&&!mode.contains(target))close()
    if(!panel.hidden&&!panel.contains(target)&&!trigger.contains(target)&&!target.closest?.(followOns))close()
  }
  doc.addEventListener('pointerdown',closeOutside)
  doc.addEventListener('focusin',closeOutside)
  doc.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.key!=='Escape'||event.target.closest?.('dialog[open],#paragraph-menu,#format-menu'))return
    if(panel.hidden&&modes.hidden)return
    if(!doc.getElementById('doc-actions').contains(event.target))return
    event.preventDefault();event.stopPropagation();close({returnFocus:true})
  })
  panel.addEventListener('click',event=>{
    const action=event.target.closest?.('button')
    if(!action||action.matches('#format,#paragraph-button')||action.closest('.width-control'))return
    close({returnFocus:panel.contains(doc.activeElement)})
  })
  return {close,updateMode}
}
