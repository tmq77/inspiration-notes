import { defaultTheme,palette,parseSeed,presets,ThemePreference } from './theme-model.mjs'

import { createColorPanel,createFontMenu } from './settings-controls.mjs'
import { paintSlider } from './colour-controls.mjs'
import { defaultTypography,normalizeTypography,renderTypography,sameTypography,typographyFaces,typographyLimits,TypographyPreview } from './typography.mjs'

export function initThemeSettings({$,beforeOpen,preserve=fn=>fn(),templates,isOtherDialogOpen}){
  let storage
  try{storage=window.localStorage}catch{}
  const prefs=new ThemePreference(storage)
  const dialog=$('settings'),hex=$('theme-hex'),picker=$('theme-picker')
  const apply=$('theme-apply'),feedback=$('theme-error'),live=$('theme-live')
  const font=$('type-font'),size=$('type-size'),leading=$('type-leading'),typeError=$('type-error')
  const colourNav=$('settings-color-nav'),typeNav=$('settings-type-nav'),templateNav=$('settings-template-nav'),codeNav=$('settings-code-nav')
  const sectionKey='inspiration.settings-page.v1'
  let preview=prefs.current,type=prefs.typography,invalid=false,section='colour'
  try{const previous=storage?.getItem(sectionKey);if(['type','templates','code'].includes(previous))section=previous}catch{}
  const fonts=new TypographyPreview({
    load:async id=>{
      const family=id==='yuan'?'Inspiration Yuan':'Inspiration Song'
      const faces=await document.fonts.load('400 16px "'+family+'"','灵感笔记')
      return faces.some(face=>face.status==='loaded')
    },
    paint:(value,phase)=>{
      preserve(()=>renderTypography(value,document.documentElement),{source:false})
      const msg=phase==='loading'?'字体加载中 · 暂用系统字体':phase==='error'?'字体加载失败 · 已回退到系统字体':''
      for(const id of ['type-load','font-feedback']){
        const el=$(id)
        el.textContent=msg;el.hidden=!msg
      }
    }
  })
  const {minSize,maxSize,minLeading,maxLeading}=typographyLimits
  size.min=minSize;size.max=maxSize;size.step=1
  leading.min=minLeading;leading.max=maxLeading;leading.step=0.01
  const fontMenu=createFontMenu({
    wrap:$('type-font-wrap'),trigger:font,value:$('type-font-value'),list:$('type-font-options'),options:typographyFaces,
    onChange:id=>applyTypography({...type,font:id})
  })
  const colourPanel=createColorPanel({
    trigger:picker,panel:$('theme-palette'),swatch:$('theme-swatch'),chip:$('theme-chip'),
    inputs:['hue','sat','light'].map(key=>$('theme-'+key)),
    outputs:['hue','sat','light'].map(key=>$('theme-'+key+'-value')),
    onChange:seed=>choose({id:'custom',seed},{fromPanel:true})
  })
  function applyTypography(value){
    type=normalizeTypography(value)
    fontMenu.set(type.font);size.value=type.size;leading.value=type.lineHeight
    paintSlider(size);paintSlider(leading)
    $('type-size-value').value=type.size+' px'
    $('type-leading-value').value=type.lineHeight.toFixed(2)
    $('type-caption').textContent=typographyFaces.find(f=>f.id===type.font).name
    typeError.textContent=''
    fonts.set(type)
    status()
  }
  function syncTypography(){applyTypography({font:type.font,size:size.valueAsNumber,lineHeight:leading.valueAsNumber})}
  size.addEventListener('input',syncTypography)
  leading.addEventListener('input',syncTypography)
  function presentSection(next){
    fontMenu.close();colourPanel.close()
    section=next
    const isType=next==='type',isTemplates=next==='templates',isCode=next==='code'
    $('settings-color').hidden=next!=='colour';$('settings-type').hidden=!isType
    $('settings-template').hidden=!isTemplates;$('settings-code').hidden=!isCode;$('appearance-footer').hidden=isTemplates||isCode
    $('settings-heading').textContent=isTemplates?'模板':isCode?'代码块':isType?'笔记排版':'外观'
    $('settings-lead').textContent=isTemplates?'把常用结构存下来，下次直接开始写。':isCode?'这些偏好即时保存，只影响代码块。':isType?'把正文调到自己读起来舒服的样子。':'选一个主色，整本手账跟着换色。'
    apply.textContent=isType?'应用排版':'应用主题'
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
    const changed=preview.id!==prefs.current.id||preview.seed!==prefs.current.seed||!sameTypography(type,prefs.typography)
    live.textContent=invalid&&section==='type'?'请先修正主题配色中的 HEX 值':changed?'正在预览 · 尚未应用':section==='type'?'当前排版已应用':'当前主题已应用'
    $('theme-caption').textContent=presets.find(p=>p.id===preview.id)?.name??'自定义'
  }
  function choose(theme,{keepInput=false,fromPanel=false}={}){
    preview={id:theme.id,seed:theme.seed}
    invalid=false;feedback.textContent=''
    if(!keepInput)hex.value=theme.seed
    if(!fromPanel)colourPanel.set(theme.seed)
    renderPalette(preview);status()
  }
  function restore(){fontMenu.close();colourPanel.close();choose(prefs.current);applyTypography(prefs.typography)}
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
  $('theme-reset').onclick=()=>section==='type'?applyTypography(defaultTypography):choose(defaultTheme)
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
    try{prefs.commit(preview,type)}
    catch{(section==='type'?typeError:feedback).textContent='外观设置未能保存，请重试。';return}
    dialog.close()
  })
  restore();presentSection(section)
}
