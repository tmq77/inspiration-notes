import { stampDesigns,normalizeStampColor,stampSvg } from './note-stamps-model.mjs'
import './note-stamps.css'

const colors=[
  ['砖红','#9C4237'],['玫瑰','#9E4568'],['焦糖','#80502E'],
  ['苔绿','#36634D'],['墨蓝','#315A84'],['烟紫','#684D8B']
]
function make(tag,attrs={},text=''){
  const el=document.createElement(tag)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
  if(text)el.textContent=text
  return el
}
const button=(text,classes='btn')=>make('button',{type:'button',class:classes},text)
const svgUrl=(id,color)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(stampSvg(id,color))

async function stampPng(id,ink){
  const image=new Image()
  image.src=svgUrl(id,ink)
  try{await image.decode()}catch{throw new Error('无法绘制这枚印章，请重试。')}
  const canvas=document.createElement('canvas')
  canvas.width=image.naturalWidth;canvas.height=image.naturalHeight
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('无法创建图像画板。')
  ctx.drawImage(image,0,0)
  const png=await new Promise((resolve,reject)=>canvas.toBlob(
    blob=>blob?.size?resolve(blob):reject(new Error('无法生成印章 PNG。')),'image/png'))
  return new File([png],'stamp-'+id+'.png',{type:'image/png'})
}

export function mountNoteStamps({insertPng,canInsert=()=>false,onInserted}={}){
  const dialog=make('dialog',{class:'stamp-dialog','aria-labelledby':'stamp-dialog-title'})
  const header=make('header',{class:'stamp-head'})
  const title=make('h2',{id:'stamp-dialog-title'},'手账印章')
  header.append(make('p',{class:'stamp-kicker'},'灵感 · 印章盒'),title)
  const closeIcon=button('×','stamp-close');closeIcon.setAttribute('aria-label','关闭印章盒')
  header.append(closeIcon)
  const cards=make('div',{class:'stamp-grid',role:'group','aria-label':'印章款式'})
  const cardMap=new Map()
  for(const stamp of stampDesigns){
    const card=button('', 'stamp-card')
    card.setAttribute('aria-pressed','false')
    const sample=make('span',{class:'stamp-art'})
    const image=make('img',{alt:'',width:'216',height:'94',draggable:'false'})
    const caption=make('span',{class:'stamp-caption'},stamp.label)
    const mark=make('span',{class:'stamp-mark','aria-hidden':'true'},'✓')
    sample.append(image);card.append(sample,caption,mark);cards.append(card)
    cardMap.set(stamp.id,{card,image})
    card.onclick=()=>{selected=stamp.id;feedback.textContent='';update()}
  }
  cardMap.get(stampDesigns[0].id).card.autofocus=true
  const inks=make('section',{class:'stamp-inks','aria-labelledby':'stamp-ink-title'})
  const inkHeading=make('h3',{id:'stamp-ink-title'},'印泥颜色')
  const theme=button('跟随主题','btn stamp-theme')
  const themeDot=make('span',{class:'stamp-dot','aria-hidden':'true'})
  theme.prepend(themeDot)
  const chips=make('div',{class:'stamp-colors',role:'group','aria-label':'预设颜色'})
  const chipMap=[]
  for(const [name,color] of colors){
    const chip=button('','stamp-chip')
    chip.setAttribute('aria-label',name);chip.title=name;chip.style.setProperty('--stamp-chip',color)
    chip.append(make('span',{'aria-hidden':'true'},'✓'))
    chip.onclick=()=>setInk(color)
    chips.append(chip);chipMap.push({chip,color})
  }
  const custom=make('div',{class:'stamp-custom'})
  const adjust=make('input',{type:'color',title:'选择自定义颜色','aria-label':'自定义印泥颜色'})
  const hex=make('input',{type:'text',placeholder:'#57428E',maxlength:'7',spellcheck:'false',autocomplete:'off','aria-label':'HEX 色值','aria-describedby':'stamp-status'})
  custom.append(adjust,hex)
  inks.append(inkHeading,theme,chips,custom)
  const feedback=make('p',{id:'stamp-status',class:'stamp-status',role:'status'})
  const footer=make('div',{class:'stamp-actions'})
  const info=make('span',{class:'stamp-info'},'保存后作为普通图片写入笔记，颜色不随主题改变。')
  const close=button('取消'),apply=button('插入印章','solid btn')
  footer.append(info,close,apply)
  dialog.append(header,cards,inks,feedback,footer);document.body.append(dialog)
  let selected=stampDesigns[0].id,ink='#57428E',currentTheme=ink,working=false,previousInk=''
  function update(){
    const valid=normalizeStampColor(hex.value)
    if(ink!==previousInk){
      for(const [id,{image}] of cardMap)image.src=svgUrl(id,ink)
      previousInk=ink
    }
    for(const [id,{card}] of cardMap){
      card.disabled=working;card.setAttribute('aria-pressed',String(id===selected))
    }
    theme.setAttribute('aria-pressed',String(valid===currentTheme))
    for(const {chip,color} of chipMap){
      chip.disabled=working;chip.setAttribute('aria-pressed',String(color===valid))
    }
    hex.setAttribute('aria-invalid',String(!valid))
    apply.disabled=working||!valid||!canInsert()||typeof insertPng!=='function'
    theme.disabled=adjust.disabled=hex.disabled=close.disabled=closeIcon.disabled=working
  }
  function setInk(color){
    ink=color;hex.value=color;adjust.value=color.toLowerCase()
    feedback.textContent='';update()
  }
  theme.onclick=()=>setInk(currentTheme)
  adjust.oninput=()=>setInk(normalizeStampColor(adjust.value)??ink)
  hex.oninput=()=>{
    const parsed=normalizeStampColor(hex.value)
    if(parsed){ink=parsed;adjust.value=ink.toLowerCase()}
    feedback.textContent=parsed?'':'请输入 # 加六位 HEX 色值。'
    update()
  }
  close.onclick=closeIcon.onclick=()=>dialog.close()
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  apply.onclick=async()=>{
    if(apply.disabled||!canInsert())return
    const stamp=stampDesigns.find(preset=>preset.id===selected)
    working=true;update();feedback.textContent='正在生成印章…'
    try{
      const png=await stampPng(stamp.id,ink)
      if(!canInsert())throw new Error('当前笔记无法插入印章，请重新打开编辑器。')
      await insertPng(png,{alt:'手账印章：'+stamp.label})
      dialog.close()
      onInserted?.()
    }catch(error){
      feedback.textContent=error?.message??'无法插入印章。'
    }finally{
      working=false;update()
      if(dialog.open)apply.focus()
    }
  }
  return {
    open(){
      if(dialog.open||typeof insertPng!=='function'||!canInsert())return false
      currentTheme=normalizeStampColor(getComputedStyle(dialog).getPropertyValue('--accent'))??'#57428E'
      themeDot.style.backgroundColor=currentTheme
      setInk(currentTheme);dialog.showModal()
      return true
    },
    isOpen:()=>dialog.open,working:()=>working
  }
}
