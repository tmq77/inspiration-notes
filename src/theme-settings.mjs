import { palette,parseSeed,presets,ThemePreference,themeStyles } from './theme-model.mjs'

import './theme-style.css'
import { createColorPanel,createTypographyMenu } from './settings-controls.mjs'
import { paintSlider } from './colour-controls.mjs'
import { defaultTypography,fontFamily,fontRoles,normalizeTypography,renderTypography,resolveTypography,sameTypography,typographyLimits,TypographyPreview } from './typography.mjs'

export function initThemeSettings({$,beforeOpen,preserve=fn=>fn(),templates,isOtherDialogOpen,refreshNumbering}){
  let storage
  try{storage=window.localStorage}catch{}
  const prefs=new ThemePreference(storage)
  const extension=$('note-extension')
  function displayExtension(show){
    extension.checked=show
    document.documentElement.toggleAttribute('data-hide-md',!show)
  }
  extension.onchange=()=>{displayExtension(extension.checked);status()}
  const numbering=$('preview-number-headings')
  function displayNumbering(enabled){
    if(numbering.checked===enabled)return
    numbering.checked=enabled
    refreshNumbering()
  }
  numbering.onchange=()=>{refreshNumbering();status()}
  const dialog=$('settings'),hex=$('theme-hex'),picker=$('theme-picker')
  const apply=$('theme-apply'),feedback=$('theme-error'),live=$('theme-live')
  const size=$('type-size'),leading=$('type-leading'),typeError=$('type-error')
  const colourNav=$('settings-color-nav'),typeNav=$('settings-type-nav'),templateNav=$('settings-template-nav'),codeNav=$('settings-code-nav')
  const sectionKey='inspiration.settings-page.v1'
  const savedPalettes=()=>Object.fromEntries(themeStyles.map(({id})=>[id,prefs.paletteFor(id)]))
  let style=prefs.style,previews=savedPalettes(),preview=prefs.current,type=prefs.typography,invalid=false,section='colour'
  const appearance=document.createElement('div')
  appearance.className='theme-style'
  const title=document.createElement('h3');title.textContent='界面风格';title.id='appearance-style-title'
  const options=document.createElement('div');options.className='theme-style-options'
  options.setAttribute('role','group');options.setAttribute('aria-labelledby',title.id)
  for(const item of themeStyles){
    const button=document.createElement('button')
    button.type='button';button.className='theme-style-option';button.dataset.style=item.id
    const sample=document.createElement('span');sample.className='theme-style-sample';sample.setAttribute('aria-hidden','true')
    sample.append(document.createElement('i'),document.createElement('i'))
    const name=document.createElement('strong');name.textContent=item.name
    const hint=document.createElement('small');hint.textContent=item.hint;hint.id='theme-style-hint-'+item.id
    button.setAttribute('aria-label',item.name);button.setAttribute('aria-describedby',hint.id)
    button.append(sample,name,hint);options.append(button)
    // Closing the palette on pointerdown can move this target before its click.
    button.addEventListener("pointerdown",e=>e.stopPropagation())
    button.onclick=()=>{
      colourPanel.close()
      if(style===item.id)return
      style=item.id;choose(previews[style]);applyTypography(type)
    }
  }
  appearance.append(title,options)
  $('settings-color').prepend(appearance)
  try{const previous=storage?.getItem(sectionKey);if(['type','templates','code'].includes(previous))section=previous}catch{}
  const fonts=new TypographyPreview({
    load:async id=>{
      const faces=await document.fonts.load('400 16px "'+fontFamily(id)+'"',id==='jetbrains'?'const 012':'灵感笔记')
      return faces.some(face=>face.status==='loaded')
    },
    paint:(value,phase,failed)=>{
      preserve(()=>renderTypography(value,document.documentElement))
      const msg=phase==='loading'?'字体加载中 · 暂用系统字体':phase==='error'?failed.join('、')+'字体加载失败 · 已回退到系统字体':''
      for(const id of ['type-load','font-feedback']){
        const el=$(id)
        el.textContent=msg;el.hidden=!msg
      }
    }
  })
  const {minSize,maxSize,minLeading,maxLeading}=typographyLimits
  size.min=minSize;size.max=maxSize;size.step=1
  leading.min=minLeading;leading.max=maxLeading;leading.step=0.01
  const fontMenus=fontRoles.map(role=>({
    key:role.key,menu:createTypographyMenu($('type-fonts'),role,id=>applyTypography({...type,[role.key]:id}))
  }))
  function closePickers(){
    for(const {menu} of fontMenus)menu.close()
    colourPanel.close()
  }
  const colourPanel=createColorPanel({
    trigger:picker,panel:$('theme-palette'),swatch:$('theme-swatch'),chip:$('theme-chip'),
    inputs:['hue','sat','light'].map(key=>$('theme-'+key)),
    outputs:['hue','sat','light'].map(key=>$('theme-'+key+'-value')),
    onChange:seed=>choose({id:'custom',seed},{fromPanel:true})
  })
  function applyTypography(value){
    type=normalizeTypography(value)
    const preset=resolveTypography(defaultTypography,style)
    for(const {key,menu} of fontMenus)menu.set(type[key],preset[key])
    size.value=type.size;leading.value=type.lineHeight
    paintSlider(size);paintSlider(leading)
    $('type-size-value').value=type.size+' px'
    $('type-leading-value').value=type.lineHeight.toFixed(2)
    $('type-caption').textContent=themeStyles.find(item=>item.id===style).name
    typeError.textContent=''
    fonts.set(type,style)
    status()
  }
  function syncTypography(){applyTypography({...type,size:size.valueAsNumber,lineHeight:leading.valueAsNumber})}
  size.addEventListener('input',syncTypography)
  leading.addEventListener('input',syncTypography)
  function presentSection(next){
    closePickers()
    section=next
    const isType=next==='type',isTemplates=next==='templates',isCode=next==='code'
    $('settings-color').hidden=next!=='colour';$('settings-type').hidden=!isType
    $('settings-template').hidden=!isTemplates;$('settings-code').hidden=!isCode;$('appearance-footer').hidden=isTemplates||isCode
    $('settings-heading').textContent=isTemplates?'模板':isCode?'代码块':isType?'笔记排版':'外观'
    $('settings-lead').textContent=isTemplates?'把常用结构存下来，下次直接开始写。':isCode?'这些偏好即时保存，只影响代码块。':isType?'可以单独指定字体。切换界面风格时，只有「跟随主题」的字体会变化。':'界面设置应用于本机所有项目。单独的纸张和背景可在「项目外观」中设置。'
    if(isTemplates&&dialog.open)templates.open();else templates.close()
    for(const [nav,on] of [[colourNav,next==='colour'],[typeNav,isType],[templateNav,isTemplates],[codeNav,isCode]]){
      if(on)nav.setAttribute('aria-current','page');else nav.removeAttribute('aria-current')
    }
    dialog.querySelector('.settings-scroll').scrollTop=0
    status()
  }
  function switchSection(next){
    if(next===section||section==='templates'&&!templates.unlocked())return
    presentSection(next)
    try{storage?.setItem(sectionKey,next)}catch{}
  }
  colourNav.onclick=()=>switchSection('colour')
  typeNav.onclick=()=>switchSection('type')
  templateNav.onclick=()=>switchSection('templates')
  codeNav.onclick=()=>switchSection('code')
  function renderPalette(theme){
    const root=document.documentElement
    root.dataset.themeStyle=style
    const colors=palette(theme.seed,style)
    for(const [role,value] of Object.entries(colors))root.style.setProperty('--'+role,value)
    void window.notes?.setWindowTitleTheme?.(colors.sidebar)?.catch(()=>{})
    for(const [i,p] of presets.entries()){
      const colors=palette(p.seed,style)
      for(const [j,key] of ['sidebar','active','accent'].entries())$('theme-presets').children[i].firstChild.children[j].style.backgroundColor=colors[key]
    }
  }
  for(const p of presets){
    const button=document.createElement('button')
    button.type='button';button.className='theme-card';button.setAttribute('aria-label',p.name)
    button.dataset.preset=p.id
    const swatches=document.createElement('span');swatches.className='theme-card-swatches';swatches.setAttribute('aria-hidden','true')
    for(let i=0;i<3;i++){
      const dot=document.createElement('span');swatches.append(dot)
    }
    const text=document.createElement('span');text.textContent=p.name
    button.append(swatches,text);button.onclick=()=>choose(p)
    $('theme-presets').append(button)
  }
  function status(){
    hex.setAttribute('aria-invalid',String(invalid));apply.disabled=invalid
    for(const b of $('theme-presets').children)b.setAttribute('aria-pressed',String(b.dataset.preset===preview.id))
    for(const b of options.children)b.setAttribute('aria-pressed',String(b.dataset.style===style))
    const dirtyPalette=themeStyles.some(({id})=>{
      const saved=prefs.paletteFor(id)
      return saved.id!==previews[id].id||saved.seed!==previews[id].seed
    })
    const colourChanged=invalid||extension.checked!==prefs.showExtension||style!==prefs.style||dirtyPalette
    const typeChanged=numbering.checked!==prefs.numberHeadings||!sameTypography(type,prefs.typography)
    for(const [nav,changed] of [[colourNav,colourChanged],[typeNav,typeChanged]]){
      nav.toggleAttribute('data-changed',changed)
      if(changed)nav.setAttribute('aria-description','有尚未应用的修改')
      else nav.removeAttribute('aria-description')
    }
    const scope=colourChanged&&typeChanged?'主题和排版':typeChanged?'排版':colourChanged?'主题':section==='type'?'排版':'主题'
    apply.textContent='应用'+scope
    live.textContent=invalid&&section==='type'?'请先修正主题配色中的 HEX 值':
      colourChanged||typeChanged?'正在预览 · 尚未应用':'当前'+scope+'已应用'
    $('theme-caption').textContent=presets.find(p=>p.id===preview.id)?.name??'自定义'
  }
  function choose(theme,{keepInput=false,fromPanel=false}={}){
    preview=previews[style]={id:theme.id,seed:theme.seed}
    invalid=false;feedback.textContent=''
    if(!keepInput)hex.value=theme.seed
    if(!fromPanel)colourPanel.set(theme.seed)
    renderPalette(preview);status()
  }
  function restore(){
    closePickers()
    style=prefs.style;previews=savedPalettes()
    displayExtension(prefs.showExtension)
    displayNumbering(prefs.numberHeadings)
    choose(prefs.current)
    applyTypography(prefs.typography)
  }
  function settleCancel(){
    if(section==='templates'&&!templates.unlocked())return
    restore()
    dialog.close()
  }
  $('settings-open').onclick=()=>{
    if(dialog.open||beforeOpen?.()===false)return
    restore()
    dialog.showModal()
    if(section==='templates')templates.open()
    $('settings-heading').focus({preventScroll:true})
  }
  $('settings-close').onclick=settleCancel
  $('theme-cancel').onclick=settleCancel
  $('theme-reset').onclick=()=>{
    if(section==='type'){
      displayNumbering(false)
      return applyTypography(defaultTypography)
    }
    displayExtension(true)
    choose(themeStyles.find(item=>item.id===style).defaultPalette)
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();settleCancel()})
  dialog.addEventListener('close',()=>{if(!dialog.open){templates.close();restore();if(!isOtherDialogOpen?.())($('settings-open').getClientRects().length?$('settings-open'):$('focus-toggle')).focus({preventScroll:true})}})
  hex.addEventListener('input',()=>{
    const seed=parseSeed(hex.value)
    if(seed)choose({id:'custom',seed},{keepInput:true})
    else{
      invalid=true;feedback.textContent='请输入 6 位 HEX 色值，例如 #57428E。';status()
    }
  })
  hex.addEventListener('blur',()=>{if(!invalid)hex.value=preview.seed})
  $('theme-form').addEventListener('submit',e=>{
    e.preventDefault();if(invalid||section==='templates')return
    try{prefs.commit(preview,type,style,previews,extension.checked,numbering.checked)}
    catch{(section==='type'?typeError:feedback).textContent='外观设置未能保存，请重试。';return}
    dialog.close()
  })
  restore();presentSection(section)
  return prefs
}
