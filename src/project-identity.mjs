import {icon,noteBadge,noteLabel} from './icons.mjs'
import {createPortableProjectIdentities,projectIdentityColors,projectIdentityIcons} from './project-identity-model.mjs'
import {paintProjectBackdrop,paintProjectPaper,paperChoices,defaultSwatches,isProjectHex} from './project-appearance.mjs'
import './project-identity.css'

const make=(tag,className,label)=>{
  const el=document.createElement(tag)
  if(className)el.className=className
  if(label)el.textContent=label
  return el
}
const button=(label,cls='btn')=>{const b=make('button',cls,label);b.type='button';return b}
const initial=name=>Array.from(String(name??'').trim())[0]?.toUpperCase()||'项目'
function tint(el,color){
  if(!el)return
  if(color){el.dataset.projectTint='';el.style.setProperty('--project-tint',color)}
  else{delete el.dataset.projectTint;el.style.removeProperty('--project-tint')}
}
function logo(container,glyph,name){
  if(glyph)container.replaceChildren(icon(glyph))
  else container.textContent=initial(name)
}
export function mountProjectIdentity({storage,api,sidebar,tabs,pinnedBefore,onOpen,onMenu,onChange,notify=()=>{},closeProjectMenu,blocked=()=>false}){
  sidebar=sidebar?.closest('.sidebar')??sidebar
  const model=createPortableProjectIdentities(storage,api)
  const surface=document.getElementById('editor')
  const system=globalThis.matchMedia?.('(prefers-color-scheme: dark)')
  const palette=x=>x.paper==='system'?{...x,paper:system?.matches?'dark':'light'}:x
  const shell=surface?.closest('.window')
  const paintPaper=(target,config)=>{
    paintProjectPaper(target,palette(config))
    if(target===surface)paintProjectBackdrop(shell,config.colors)
  }
  const head=sidebar?.querySelector('#project-head')
  const switcher=sidebar?.querySelector('#project')
  const headBadge=make('span','badge project-identity-head-badge')
  headBadge.setAttribute('aria-hidden','true')
  headBadge.hidden=true
  head?.prepend(headBadge)
  const pins=make('details','favorites project-identity-pins')
  pins.id='project-pins';pins.open=true;pins.hidden=true
  const summary=make('summary')
  const count=make('span','project-identity-pin-count')
  summary.append(icon('right','favorite-chevron'),icon('bookmark'),make('strong','','项目置顶'),count)
  const list=make('div','project-pin-list')
  pins.append(summary,list);pinnedBefore?.before(pins)

  const dialog=make('dialog','project-identity-dialog')
  dialog.setAttribute('aria-labelledby','project-identity-title')
  const form=make('form','project-identity-form')
  const title=make('h2','','项目外观')
  title.id='project-identity-title'
  const hint=make('p','project-identity-hint')
  const preview=make('div','project-identity-preview')
  const previewIcon=make('span','badge')
  previewIcon.setAttribute('aria-hidden','true')
  const previewName=make('strong')
  preview.append(previewIcon,previewName,make('span','project-identity-preview-label','项目标识预览'))
  const fieldset=(label,cls)=>{const x=make('fieldset',cls);x.append(make('legend','',label));return x}
  const glyphGroup=fieldset('项目图标','project-identity-choices')
  const colorGroup=fieldset('标识颜色','project-identity-choices')
  function option(group,name,value,label,decoration){
    const wrap=make('label','project-identity-option')
    const input=make('input')
    input.type='radio';input.name=name;input.value=value
    wrap.append(input,decoration,make('span','',label))
    group.append(wrap)
    return input
  }
  const glyphs=new Map(projectIdentityIcons.map(([value,label])=>{
    const preview=glyph=>{const s=make('span','project-identity-choice-icon');s.setAttribute('aria-hidden','true');if(glyph)s.append(icon(glyph));else s.textContent='Aa';return s}
    return [value,option(glyphGroup,'project-glyph',value,label,preview(value))]
  }))
  const colors=new Map(projectIdentityColors.map(([value,label])=>{
    const s=make('span','project-identity-color')
    s.setAttribute('aria-hidden','true')
    if(value)s.style.setProperty('--swatch',value)
    return [value,option(colorGroup,'project-color',value,label,s)]
  }))
  const customWrap=make('label','project-identity-custom')
  const custom=make('input')
  custom.id='project-identity-hex';custom.placeholder='#6754A5';custom.maxLength=7;custom.spellcheck=false;custom.autocomplete='off'
  custom.setAttribute('aria-describedby','project-identity-error')
  customWrap.append(make('span','','或输入 HEX'),custom)
  const nameWrap=make('label','project-identity-name','项目显示名')
  const nameInput=make('input')
  nameInput.maxLength=100
  nameWrap.append(nameInput)
  const panel=make('section','project-identity-panel')
  panel.append(make('strong','project-identity-panel-title','桌面与纸张'))
  const sample=make('div','project-identity-sample')
  const sheet=make('div','project-identity-sample-sheet')
  sheet.append(make('strong','','一页灵感'),make('small','','渐变仅用于当前项目，不影响导出'))
  sample.append(sheet);panel.append(sample)
  const paperGroup=fieldset('纸张亮度','project-identity-choices')
  const papers=new Map(paperChoices.map(([value,label])=>[value,option(paperGroup,'project-paper',value,label,make('span'))]))
  const swatchTitle=make('span','project-identity-swatch-title','背景渐变')
  const swatches=make('div','project-identity-swatches')
  const addSwatch=button('添加颜色')
  swatchTitle.append(addSwatch)
  const settings=make('div','project-identity-settings')
  const range=make('label','project-identity-range','纸张透色')
  const transparency=make('input')
  transparency.id='project-paper-translucency';transparency.type='range';transparency.min=0;transparency.max=100
  const translucencyValue=make('output');translucencyValue.htmlFor=transparency.id
  range.append(transparency,translucencyValue)
  const grainWrap=make('label','project-identity-grain')
  const grain=make('input');grain.type='checkbox'
  grainWrap.append(grain,document.createTextNode(' 细纸纹'))
  settings.append(range,grainWrap)
  panel.append(paperGroup,swatchTitle,swatches,settings)
  const error=make('p','error')
  error.id='project-identity-error';error.setAttribute('role','status')
  const actions=make('div','actions')
  const cancel=button('取消'),apply=button('应用','btn solid')
  apply.type='submit';cancel.onclick=()=>{dialog.close();rollbackPreview()}
  actions.append(cancel,apply)
  form.append(title,hint,preview,nameWrap,glyphGroup,colorGroup,customWrap,panel,error,actions)
  dialog.append(form);document.body.append(dialog)
  let active=null,snapshot=null,customMode=false,pinSignature='',stops=[],committing=false
  const projectAppearance=button('项目外观…','open-folder project-identity-open')
  projectAppearance.id='project-appearance'
  projectAppearance.prepend(icon('palette'))
  projectAppearance.setAttribute('aria-haspopup','dialog')
  projectAppearance.disabled=true
  const reveal=sidebar?.querySelector('#project-reveal')
  reveal?.before(projectAppearance)
  projectAppearance.onclick=()=>{
    if(!active||blocked())return
    closeProjectMenu?.(true)
    open(active)
  }

  const currentGlyph=()=>form.querySelector('[name=project-glyph]:checked')?.value??''
  const currentColor=()=>customMode?custom.value.trim():form.querySelector('[name=project-color]:checked')?.value??''
  const displayName=p=>model.get(p?.id).name||p?.name||''
  function formConfig(){
    const color=currentColor()
    return {...model.get(snapshot?.id),name:nameInput.value.trim(),color,glyph:currentGlyph(),
      paper:form.querySelector('[name=project-paper]:checked')?.value??'',colors:[...stops],
      translucency:Number(transparency.value),grain:grain.checked}
  }
  function drawDialogPreview(){
    if(!snapshot)return
    const config=formConfig(),label=config.name||snapshot.name
    tint(preview,isProjectHex(config.color)?config.color:'')
    previewName.textContent=label
    logo(previewIcon,config.glyph,label)
    transparency.disabled=!stops.length
    translucencyValue.value=config.translucency+'%'
    paintPaper(sample,config)
    if(snapshot.id===active?.id)paintPaper(surface,config)
  }
  function drawSwatches(){
    addSwatch.disabled=stops.length>=3
    swatches.replaceChildren(...stops.map((stop,index)=>{
      const cell=make('div','project-identity-swatch')
      const color=make('input')
      color.type='color';color.value=stop;color.setAttribute('aria-label','渐变色 '+(index+1))
      color.oninput=()=>{stops[index]=color.value.toUpperCase();drawDialogPreview()}
      const remove=button('','icon-btn')
      remove.setAttribute('aria-label','移除渐变色 '+(index+1))
      remove.append(icon('close'))
      remove.onclick=()=>{stops.splice(index,1);drawSwatches();drawDialogPreview();(swatches.querySelectorAll('input')[index]??addSwatch).focus()}
      cell.append(color,remove)
      return cell
    }))
    swatches.hidden=!stops.length
  }
  addSwatch.onclick=()=>{
    if(stops.length>=3)return
    stops.push(defaultSwatches[stops.length]);drawSwatches();drawDialogPreview()
    swatches.lastElementChild?.querySelector('input')?.focus()
  }
  form.addEventListener('input',drawDialogPreview)
  form.addEventListener('change',event=>{
    if(event.target?.name==='project-color'){customMode=false;custom.value=''}
    drawDialogPreview()
  })
  custom.addEventListener('input',()=>{
    customMode=Boolean(custom.value.trim())
    if(customMode)for(const input of colors.values())input.checked=false
    else colors.get('').checked=true
    error.textContent='';custom.removeAttribute('aria-invalid')
  })
  form.onsubmit=async event=>{
    event.preventDefault()
    if(committing)return
    if(!snapshot||active?.id!==snapshot.id){dialog.close();return}
    const config=formConfig()
    if(config.color&&!isProjectHex(config.color)){
      error.textContent='请输入 # 后跟六位十六进制颜色，例如 #6754A5。'
      custom.setAttribute('aria-invalid','true');custom.focus();return
    }
    try{
      committing=true;apply.disabled=true;cancel.disabled=true
      form.inert=true
      await model.change(snapshot.id,row=>({...config,pins:row.pins}))
      dialog.close();paintPaper(surface,model.get(active?.id));onChange?.()
    }catch(e){error.textContent=e.message}
    finally{committing=false;apply.disabled=false;cancel.disabled=false;form.inert=false;if(dialog.open)apply.focus()}
  }
  function rollbackPreview(){snapshot=null;paintPaper(surface,model.get(active?.id))}
  dialog.addEventListener('cancel',event=>{if(committing)event.preventDefault();else rollbackPreview()})
  dialog.addEventListener('close',()=>{if(!dialog.open)rollbackPreview()})
  system?.addEventListener('change',()=>{if(dialog.open)drawDialogPreview();else paintPaper(surface,model.get(active?.id))})
  function open(project){
    if(!api||!project||active?.id!==project.id||dialog.open||blocked())return false
    snapshot=project
    const prefs=model.get(project.id)
    hint.textContent='外观保存在项目里，换电脑导入时也会保留。'
    nameInput.value=prefs.name;nameInput.placeholder=project.name
    papers.get(prefs.paper).checked=true
    stops=[...prefs.colors]
    transparency.value=prefs.translucency
    grain.checked=prefs.grain
    const glyph=glyphs.get(prefs.glyph)
    glyph.checked=true
    customMode=Boolean(prefs.color&&!colors.has(prefs.color))
    custom.value=customMode?prefs.color:''
    for(const [color,input] of colors)input.checked=!customMode&&color===prefs.color
    error.textContent='';custom.removeAttribute('aria-invalid')
    drawSwatches();drawDialogPreview()
    dialog.showModal()
    nameInput.focus()
    return true
  }
  function badge(target,p){
    if(!target||!p)return
    const prefs=model.get(p.id)
    tint(target,prefs.color)
    logo(target,prefs.glyph,displayName(p))
  }
  function paint(project){
    active=project??null
    projectAppearance.disabled=!project||!api
    const prefs=model.get(project?.id)
    if(dialog.open&&snapshot?.id===project?.id)drawDialogPreview()
    else paintPaper(surface,prefs)
    tint(sidebar,prefs.color)
    tint(tabs,prefs.color)
    headBadge.hidden=!project||!(prefs.color||prefs.glyph)
    head?.classList.toggle('has-project-identity',!headBadge.hidden)
    if(project){badge(headBadge,project);badge(switcher?.querySelector('.badge'),project)}
  }
  function paintPins(project,relative){
    const paths=model.get(project?.id).pins
    const signature=JSON.stringify([project?.id,relative,paths])
    if(signature===pinSignature)return
    pinSignature=signature
    const focus=list.contains(document.activeElement)?document.activeElement.dataset?.projectPinPath:null
    pins.hidden=!paths.length;count.textContent=String(paths.length)
    list.replaceChildren(...paths.map(file=>{
      const pieces=file.split('/'),name=pieces.pop()
      const item={type:'file',rel:file,name}
      const entry=button('','favorite-row project-identity-pin-row')
      entry.dataset.projectPinPath=file
      entry.setAttribute('aria-label','置顶：'+file)
      entry.setAttribute('aria-current',String(file===relative))
      entry.title='置顶：'+file
      const copy=make('span','favorite-copy')
      copy.append(noteLabel(name,'','strong'),make('small','',pieces.join('/')||'项目根目录'))
      entry.append(noteBadge(name),copy)
      entry.onclick=()=>{if(active?.id===project.id&&!blocked())onOpen?.(file)}
      onMenu?.(entry,item)
      return entry
    }))
    if(focus){
      const target=[...list.children].find(el=>el.dataset.projectPinPath===focus)
      ;(target??(paths.length?summary:head))?.focus({preventScroll:true})
    }
  }
  return {open,paint,badge,paintPins,displayName,
    load:async p=>{if(p&&api)try{await model.load(p.id)}catch(e){notify(e.message)}},
    ensurePortable:p=>model.load(p.id),
    isOpen:()=>dialog.open,working:()=>committing,
    hasPin:(p,file)=>model.has(p?.id,file),
    async togglePin(p,file){
      if(!p||p.id!==active?.id)return
      let result
      try{result=await model.toggle(p.id,file)}catch(e){notify(e.message);return}
      if(result==='limit')notify('一个项目最多置顶 32 篇笔记。')
      if(result==='invalid')notify('只能置顶项目里的 Markdown 笔记。')
      if(result==='pinned'||result==='removed')onChange?.()
    },
    remap:(p,old,next)=>api?model.remap(p?.id,old,next):undefined
  }
}
