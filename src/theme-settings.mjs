import { defaultTheme,palette,parseSeed,presets,ThemePreference } from './theme-model.mjs'

export function initThemeSettings({$,beforeOpen}){
  let storage
  try{storage=window.localStorage}catch{}
  const prefs=new ThemePreference(storage)
  const dialog=$('settings'),hex=$('theme-hex'),picker=$('theme-picker')
  const apply=$('theme-apply'),feedback=$('theme-error'),live=$('theme-live')
  let preview=prefs.current,invalid=false
  function renderPalette(theme){
    const root=document.documentElement
    for(const [role,value] of Object.entries(palette(theme.seed)))root.style.setProperty('--'+role,value)
  }
  for(const p of presets){
    const button=document.createElement('button')
    button.type='button';button.className='theme-card';button.setAttribute('aria-label',p.name)
    button.dataset.preset=p.id
    const swatches=document.createElement('span');swatches.className='theme-card-swatches';swatches.setAttribute('aria-hidden','true')
    const colors=palette(p.seed)
    for(const key of ['sidebar','active','accent']){
      const dot=document.createElement('span');dot.style.backgroundColor=colors[key];swatches.append(dot)
    }
    const text=document.createElement('span');text.textContent=p.name
    button.append(swatches,text);button.onclick=()=>choose(p)
    $('theme-presets').append(button)
  }
  function status(){
    hex.setAttribute('aria-invalid',String(invalid));apply.disabled=invalid
    for(const b of $('theme-presets').children)b.setAttribute('aria-pressed',String(b.dataset.preset===preview.id))
    const changed=preview.id!==prefs.current.id||preview.seed!==prefs.current.seed
    live.textContent=changed?'正在预览 · 尚未应用':'当前主题已应用'
    $('theme-caption').textContent=presets.find(p=>p.id===preview.id)?.name??'自定义'
  }
  function choose(theme,{keepInput=false}={}){
    preview={id:theme.id,seed:theme.seed}
    invalid=false;feedback.textContent=''
    if(!keepInput)hex.value=theme.seed
    picker.value=theme.seed
    renderPalette(preview);status()
  }
  function settleCancel(){
    choose(prefs.current)
    dialog.close()
  }
  $('settings-open').onclick=()=>{
    if(dialog.open||beforeOpen?.()===false)return
    choose(prefs.current)
    dialog.showModal()
    $('settings-heading').focus({preventScroll:true})
  }
  $('settings-close').onclick=settleCancel
  $('theme-cancel').onclick=settleCancel
  $('theme-reset').onclick=()=>choose(defaultTheme)
  dialog.addEventListener('cancel',e=>{e.preventDefault();settleCancel()})
  dialog.addEventListener('close',()=>{if(!dialog.open){choose(prefs.current);$('settings-open').focus({preventScroll:true})}})
  picker.addEventListener('input',()=>{const seed=parseSeed(picker.value);if(seed)choose({id:'custom',seed})})
  hex.addEventListener('input',()=>{
    const seed=parseSeed(hex.value)
    if(seed)choose({id:'custom',seed},{keepInput:true})
    else{
      invalid=true;feedback.textContent='请输入 6 位 HEX 色值，例如 #57428E。';status()
    }
  })
  hex.addEventListener('blur',()=>{if(!invalid)hex.value=preview.seed})
  $('theme-form').addEventListener('submit',e=>{
    e.preventDefault();if(invalid)return
    try{prefs.commit(preview)}
    catch{feedback.textContent='外观设置未能保存，请重试。';return}
    dialog.close()
  })
  choose(prefs.current)
}
