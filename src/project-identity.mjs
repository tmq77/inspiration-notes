import {icon} from './icons.mjs'
import {createProjectIdentities,projectIdentityColors,projectIdentityIcons} from './project-identity-model.mjs'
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
export function mountProjectIdentity({storage,sidebar,tabs,pinnedBefore,onOpen,onMenu,onChange,notify=()=>{},closeProjectMenu,blocked=()=>false}){
  sidebar=sidebar?.closest('.sidebar')??sidebar
  const model=createProjectIdentities(storage)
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
  summary.append(icon('right','favorite-chevron'),icon('bookmark'),make('strong','','置顶笔记'),count)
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
  preview.append(previewIcon,previewName,make('span','project-identity-preview-label','只改变项目标识'))
  const fieldset=(label,cls)=>{const x=make('fieldset',cls);x.append(make('legend','',label));return x}
  const glyphGroup=fieldset('项目图标','project-identity-choices')
  const colorGroup=fieldset('项目颜色','project-identity-choices')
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
  const error=make('p','error')
  error.id='project-identity-error';error.setAttribute('role','status')
  const actions=make('div','actions')
  const cancel=button('取消'),apply=button('应用','btn solid')
  apply.type='submit';cancel.onclick=()=>dialog.close()
  actions.append(cancel,apply)
  form.append(title,hint,preview,glyphGroup,colorGroup,customWrap,error,actions)
  dialog.append(form);document.body.append(dialog)
  let active=null,snapshot=null,customMode=false,pinSignature=''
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
  function drawDialogPreview(){
    if(!snapshot)return
    const color=currentColor()
    tint(preview,/^#[\da-f]{6}$/i.test(color)?color:'')
    logo(previewIcon,currentGlyph(),snapshot.name)
  }
  form.addEventListener('change',event=>{
    if(event.target?.name==='project-color'){customMode=false;custom.value=''}
    drawDialogPreview()
  })
  custom.addEventListener('input',()=>{
    customMode=Boolean(custom.value.trim())
    if(customMode)for(const input of colors.values())input.checked=false
    else colors.get('').checked=true
    error.textContent='';custom.removeAttribute('aria-invalid');drawDialogPreview()
  })
  form.onsubmit=event=>{
    event.preventDefault()
    if(!snapshot||active?.id!==snapshot.id){dialog.close();return}
    if(!model.set(snapshot.id,{color:currentColor(),glyph:currentGlyph()})){
      error.textContent='请输入 # 后跟六位十六进制颜色，例如 #6754A5。'
      custom.setAttribute('aria-invalid','true');custom.focus();return
    }
    dialog.close();onChange?.()
  }
  dialog.addEventListener('close',()=>{snapshot=null})
  function open(project){
    if(!project||active?.id!==project.id||dialog.open||blocked())return false
    snapshot=project
    const prefs=model.get(project.id)
    hint.textContent='为「'+project.name+'」挑选独立颜色和图标，不影响正文纸面。'
    previewName.textContent=project.name
    const glyph=glyphs.get(prefs.glyph)
    glyph.checked=true
    customMode=Boolean(prefs.color&&!colors.has(prefs.color))
    custom.value=customMode?prefs.color:''
    for(const [color,input] of colors)input.checked=!customMode&&color===prefs.color
    error.textContent='';custom.removeAttribute('aria-invalid')
    drawDialogPreview()
    dialog.showModal()
    glyph.focus()
    return true
  }
  function badge(target,p){
    if(!target||!p)return
    const prefs=model.get(p.id)
    tint(target,prefs.color)
    logo(target,prefs.glyph,p.name)
  }
  function paint(project){
    active=project??null
    projectAppearance.disabled=!project
    const prefs=model.get(project?.id)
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
      copy.append(make('strong','',name),make('small','',pieces.join('/')||'项目根目录'))
      entry.append(icon('file'),copy)
      entry.onclick=()=>{if(active?.id===project.id&&!blocked())onOpen?.(file)}
      onMenu?.(entry,item)
      return entry
    }))
    if(focus){
      const target=[...list.children].find(el=>el.dataset.projectPinPath===focus)
      ;(target??(paths.length?summary:head))?.focus({preventScroll:true})
    }
  }
  return {open,paint,badge,paintPins,isOpen:()=>dialog.open,
    hasPin:(p,file)=>model.has(p?.id,file),
    togglePin(p,file){
      if(!p||p.id!==active?.id)return
      const result=model.toggle(p.id,file)
      if(result==='limit')notify('一个项目最多置顶 32 篇笔记。')
      if(result==='invalid')notify('只能置顶项目里的 Markdown 笔记。')
      if(result==='pinned'||result==='removed')onChange?.()
    },
    remap:(p,old,next)=>model.remap(p?.id,old,next)
  }
}
