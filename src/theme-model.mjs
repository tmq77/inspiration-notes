import { defaultTypography,normalizeTypography,sameTypography } from './typography.mjs'

export const presets=Object.freeze([
  Object.freeze({id:'paper',name:'纸页紫',seed:'#57428E'}),
  Object.freeze({id:'moss',name:'墨绿',seed:'#22654D'}),
  Object.freeze({id:'mist',name:'雾蓝',seed:'#42668D'}),
  Object.freeze({id:'sand',name:'暖砂',seed:'#976348'})
])
export const defaultTheme=Object.freeze({id:presets[0].id,seed:presets[0].seed})
export const themeStyles=Object.freeze([
  Object.freeze({id:'classic',name:'经典纸页',hint:'中性色纸页 · 清晰层次',defaultPalette:defaultTheme}),
  Object.freeze({id:'soft',name:'柔光拟态',hint:'柔和浮雕 · 彩色光影',defaultPalette:Object.freeze({id:'mist',seed:'#42668D'})}),
  Object.freeze({id:'sketch',name:'手绘纸本',hint:'石墨线条 · 彩铅轻涂',defaultPalette:Object.freeze({id:'moss',seed:'#22654D'})})
])
const styleDefaults=Object.fromEntries(themeStyles.map(style=>[style.id,style.defaultPalette]))
const validStyle=style=>typeof style==='string'&&Object.hasOwn(styleDefaults,style)
export const themeStorageKey='inspiration.theme.v1'
export function parseSeed(value){
  if(typeof value!=='string')return null
  const match=/^#?([0-9a-f]{6})$/i.exec(value.trim())
  return match?'#'+match[1].toUpperCase():null
}
const hex=n=>Math.round(n).toString(16).padStart(2,'0').toUpperCase()
const rgb=seed=>[1,3,5].map(i=>parseInt(seed.slice(i,i+2),16))
function mix(from,to,weight){
  const a=rgb(from),b=rgb(to)
  return '#'+a.map((v,i)=>hex(v+(b[i]-v)*weight)).join('')
}
function luminance(seed){
  const channels=rgb(seed).map(v=>{
    const s=v/255
    return s<=.04045?s/12.92:((s+.055)/1.055)**2.4
  })
  return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]
}
export function contrast(a,b){
  const x=luminance(a),y=luminance(b)
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
// Surfaces are intentionally light. Darken control inks when the seed itself is too light.
function usable(seed,surfaces,ratio){
  for(let i=0;i<=100;i++){
    const c=mix(seed,'#000000',i/100)
    if(surfaces.every(bg=>contrast(c,bg)>=ratio))return c
  }
  return '#000000'
}
export function palette(input,style='classic'){
  const soft=style==='soft',sketch=style==='sketch'
  const seed=parseSeed(input)??(validStyle(style)?styleDefaults[style].seed:defaultTheme.seed)
  const light=(colour,weight)=>mix(colour,seed,weight)
  const surfaces=sketch?{
    paper:'#FFFEFB',sidebar:'#F7F6F2',strip:'#F7F6F2',active:light('#FFFEFB',.135),
    hover:light('#F9F8F5',.065),source:'#FAF9F6',raised:'#FFFEFA',wash:'#F5F4F0',
    badge:light('#FFFEFB',.14),desk:'#EFEEE9'
  }:soft?{
    paper:light('#FEFFFF',.025),
    sidebar:light('#F9FBFE',.059),
    strip:light('#FAFCFF',.042),
    active:light('#F8FAFD',.16),
    hover:light('#F9FBFD',.095),
    source:light('#FCFDFF',.032),
    raised:light('#FDFFFF',.030),
    wash:light('#FAFCFE',.046),
    badge:light('#F5FAFE',.15),
    desk:light('#F9FCFF',.078)
  }:{
    // Shared neutral surfaces; the chosen colour is used for emphasis, not page tint.
    paper:'#FFFFFF',
    sidebar:'#F6F7F9',
    strip:'#F3F4F6',
    active:light('#FFFFFF',.12),
    hover:'#ECEEF2',
    source:'#F8F9FA',
    raised:'#FFFFFF',
    wash:'#F4F5F7',
    badge:light('#FFFFFF',.15),
    desk:'#EEF0F3'
  }
  const bases=Object.values(surfaces)
  const accent=usable(seed,[...bases,'#FFFFFF'],4.60)
  return {
    ...surfaces,
    'paper-accent':accent,
    'paper-accent-dark':mix(accent,'#FFFFFF',.66),
    ink:sketch?'#30312F':soft?mix('#23222B',accent,.10):'#232630',
    muted:usable(sketch?'#65635F':soft?mix('#63606C',accent,.14):'#5F6470',bases,4.60),
    accent,
    'accent-strong':mix(accent,'#15121C',.18),
    'on-accent':'#FFFFFF',
    focus:sketch?accent:usable(mix(accent,'#585063',.18),bases,4.60),
    line:sketch?'#DCDAD3':soft?light('#F2F5FA',.11):'#DFE3E8',
    'control-edge':usable(sketch?'#928F88':soft?light('#AAA3B0',.29):'#89909B',bases,3.05),
    'brand-mid':mix(accent,'#FFFFFF',.22),
    'depth-light':soft?light('#FFFFFF',.017):'#FFFFFF',
    'depth-dark':soft?light('#BEC9D5',.25):'#AEB5BF',
    'sheet-edge':soft?light('#DAE2ED',.14):'#DCE1E8',
    'shadow':sketch?'#342C201F':soft?light('#2E3945',.30)+'33':'#20162726',
    'backdrop':sketch?'#29272154':'#21192F59'
  }
}
function resolveTheme(value){
  if(value?.id==='custom'){
    const seed=parseSeed(value.seed)
    return seed?{id:'custom',seed}:null
  }
  const p=presets.find(p=>p.id===value?.id)
  return p?{id:p.id,seed:p.seed}:null
}
export class ThemePreference{
  #storage
  #style='classic'
  #palettes={...styleDefaults}
  #typography=defaultTypography
  #showExtension=true
  #numberHeadings
  constructor(storage){
    this.#storage=storage
    try{
      const saved=JSON.parse(storage?.getItem(themeStorageKey)??'null')
      if(saved?.version===1){
        this.#style=validStyle(saved.style)?saved.style:'classic'
        for(const style of themeStyles){
          this.#palettes[style.id]=resolveTheme(saved.palettes?.[style.id])??style.defaultPalette
        }
        // v1 originally stored only root-level colour fields, which belong to classic.
        this.#palettes[this.#style]=resolveTheme(saved)??this.#palettes[this.#style]
        this.#typography=normalizeTypography(saved.typography)
        this.#showExtension=saved.showExtension!==false
        if(typeof saved.numberHeadings==='boolean')this.#numberHeadings=saved.numberHeadings
      }
    }catch{}
    // Older versions saved numbering separately. Only migrate it on Apply.
    if(this.#numberHeadings===undefined){
      try{if(storage?.getItem('inspiration.number-headings')==='true')this.#numberHeadings=true}catch{}
    }
  }
  get style(){return this.#style}
  get current(){return this.paletteFor(this.style)}
  paletteFor(style){return {...(validStyle(style)?this.#palettes[style]:defaultTheme)}}
  get typography(){return {...this.#typography}}
  get showExtension(){return this.#showExtension}
  get numberHeadings(){return this.#numberHeadings===true}
  commit(input,typography=this.#typography,style=this.#style,previews={},showExtension=this.#showExtension,numberHeadings=this.numberHeadings){
    const next=resolveTheme(input)
    if(!next||!validStyle(style))throw new TypeError('无效的主题')
    if(!this.#storage)throw new Error('外观设置存储不可用')
    const type=normalizeTypography(typography)
    const palettes=Object.fromEntries(themeStyles.map(({id})=>[id,resolveTheme(previews[id])??this.#palettes[id]]))
    palettes[style]=next
    const saved={version:1,...next}
    if(style!=='classic'||themeStyles.some(({id,defaultPalette})=>id!=='classic'&&
      (palettes[id].seed!==defaultPalette.seed||palettes[id].id!==defaultPalette.id))){
      saved.style=style;saved.palettes=palettes
    }
    if(!sameTypography(type,defaultTypography))saved.typography=type
    if(showExtension===false)saved.showExtension=false
    // Persist an explicit false after reset so a legacy true cannot take over.
    if(numberHeadings||this.#numberHeadings!==undefined)saved.numberHeadings=numberHeadings===true
    this.#storage.setItem(themeStorageKey,JSON.stringify(saved))
    this.#style=style;this.#palettes=palettes;this.#typography=type
    this.#showExtension=showExtension!==false
    this.#numberHeadings=saved.numberHeadings
  }
}
