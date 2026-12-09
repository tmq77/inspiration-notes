import { defaultTypography,normalizeTypography,sameTypography } from './typography.mjs'

export const presets=Object.freeze([
  Object.freeze({id:'paper',name:'纸页紫',seed:'#57428E'}),
  Object.freeze({id:'moss',name:'墨绿',seed:'#22654D'}),
  Object.freeze({id:'mist',name:'雾蓝',seed:'#42668D'}),
  Object.freeze({id:'sand',name:'暖砂',seed:'#976348'})
])
export const defaultTheme=Object.freeze({id:presets[0].id,seed:presets[0].seed})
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
export function palette(input){
  const seed=parseSeed(input)??defaultTheme.seed
  const light=(colour,weight)=>mix(colour,seed,weight)
  const surfaces={
    paper:light('#FFFFFC',.022),
    sidebar:light('#FAF9FA',.090),
    strip:light('#F8F7FA',.105),
    active:light('#FFFFFE',.165),
    hover:light('#F7F6F9',.115),
    source:light('#FDFDFF',.044),
    raised:light('#FFFFFF',.008),
    wash:light('#FCFAFC',.064),
    badge:light('#FCFAFE',.154)
  }
  const bases=Object.values(surfaces)
  const accent=usable(seed,[...bases,'#FFFFFF'],4.60)
  return {
    ...surfaces,
    ink:mix('#23222B',accent,.10),
    muted:usable(mix('#63606C',accent,.14),bases,4.60),
    accent,
    'accent-strong':mix(accent,'#15121C',.18),
    'on-accent':'#FFFFFF',
    focus:usable(mix(accent,'#585063',.18),bases,4.60),
    line:light('#F4F2F6',.13),
    'control-edge':usable(light('#AAA3B0',.29),bases,3.05),
    'brand-mid':mix(accent,'#FFFFFF',.22),
    'shadow':'#20162726',
    'backdrop':'#21192F59'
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
  #current=defaultTheme
  #typography=defaultTypography
  constructor(storage){
    this.#storage=storage
    try{
      const saved=JSON.parse(storage?.getItem(themeStorageKey)??'null')
      if(saved?.version===1){
        this.#current=resolveTheme(saved)??defaultTheme
        this.#typography=normalizeTypography(saved.typography)
      }
    }catch{}
  }
  get current(){return {...this.#current}}
  get typography(){return {...this.#typography}}
  commit(input,typography=this.#typography){
    const next=resolveTheme(input)
    if(!next)throw new TypeError('无效的主题')
    if(!this.#storage)throw new Error('外观设置存储不可用')
    const type=normalizeTypography(typography)
    const saved={version:1,...next}
    if(!sameTypography(type,defaultTypography))saved.typography=type
    this.#storage.setItem(themeStorageKey,JSON.stringify(saved))
    this.#current=next;this.#typography=type
  }
}
