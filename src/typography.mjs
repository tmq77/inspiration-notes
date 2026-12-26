const textFaces=Object.freeze([
  {id:'system',name:'系统默认'},
  {id:'sans',name:'思源黑体 SC',family:'Inspiration Sans'},
  {id:'wenkai',name:'霞鹜文楷',family:'Inspiration WenKai'},
  {id:'yuan',name:'975 圆体 SC',family:'Inspiration Yuan'},
  {id:'song',name:'思源宋体 SC',family:'Inspiration Song'}
].map(Object.freeze))
const monoFaces=Object.freeze([
  {id:'system',name:'系统等宽'},
  {id:'jetbrains',name:'JetBrains Mono',family:'Inspiration Mono'}
].map(Object.freeze))
export const fontRoles=Object.freeze([
  {key:'ui',name:'界面',variable:'--ui-font',faces:textFaces},
  {key:'heading',name:'标题',variable:'--heading-font',faces:textFaces},
  {key:'font',name:'正文',variable:'--note-font',faces:textFaces},
  {key:'code',name:'代码',variable:'--note-mono',faces:monoFaces}
].map(Object.freeze))
const defaults={
  classic:{ui:'system',heading:'sans',font:'system',code:'jetbrains'},
  soft:{ui:'sans',heading:'yuan',font:'sans',code:'jetbrains'},
  sketch:{ui:'system',heading:'wenkai',font:'wenkai',code:'jetbrains'}
}
export const defaultTypography=Object.freeze({ui:'theme',heading:'theme',font:'theme',code:'theme',size:15,lineHeight:1.83})
export const typographyLimits=Object.freeze({minSize:13,maxSize:26,minLeading:1.55,maxLeading:2.20})
function valid(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max}
export function normalizeTypography(value){
  const {minSize,maxSize,minLeading,maxLeading}=typographyLimits
  return {
    ...Object.fromEntries(fontRoles.map(({key,faces})=>[key,faces.some(f=>f.id===value?.[key])?value[key]:'theme'])),
    size:valid(value?.size,minSize,maxSize)?Math.round(value.size):defaultTypography.size,
    lineHeight:valid(value?.lineHeight,minLeading,maxLeading)?Math.round(value.lineHeight*100)/100:defaultTypography.lineHeight
  }
}
export function sameTypography(a,b){
  return a.size===b.size&&a.lineHeight===b.lineHeight&&fontRoles.every(({key})=>a[key]===b[key])
}
export function resolveTypography(value,style){
  const type=normalizeTypography(value)
  const preset=Object.hasOwn(defaults,style)?defaults[style]:defaults.classic
  for(const {key} of fontRoles)if(type[key]==='theme')type[key]=preset[key]
  return type
}
export function fontFamily(id){
  return [...textFaces,...monoFaces].find(f=>f.id===id)?.family
}
export function renderTypography(type,root){
  for(const {key,variable} of fontRoles){
    const fallback=key==='code'?'var(--system-mono)':'var(--note-system)'
    const family=fontFamily(type[key])
    root.style.setProperty(variable,family?'"'+family+'",'+fallback:fallback)
  }
  root.dataset.noteFont=type.font
  root.style.setProperty('--note-size',type.size+'px')
  root.style.setProperty('--note-leading',String(type.lineHeight))
}

// Shared roles load a face once. A late result can only paint the current
// choices, never a previous preview or a style the user has cancelled.
export class TypographyPreview{
  #load
  #paint
  #current=null
  #state=new Map([['system','ready']])
  constructor({load,paint}){this.#load=load;this.#paint=paint}
  #render(){
    const style={...this.#current},failed=[]
    let loading=false
    for(const {key,name} of fontRoles){
      const state=this.#state.get(style[key])
      if(state==='ready')continue
      if(state==='error')failed.push(name)
      else loading=true
      style[key]='system'
    }
    this.#paint(style,failed.length?'error':loading?'loading':'ready',failed)
  }
  set(value,style){
    const next=resolveTypography(value,style),previous=this.#current
    if(previous&&sameTypography(next,previous))return
    this.#current=next
    for(const {key} of fontRoles){
      const id=next[key]
      if(this.#state.get(id)==='error'&&previous?.[key]!==id)this.#state.delete(id)
      if(this.#state.has(id))continue
      this.#state.set(id,'loading')
      let job
      try{job=this.#load(id)}catch(e){job=Promise.reject(e)}
      Promise.resolve(job).then(ok=>this.#finish(id,ok),()=>this.#finish(id,false))
    }
    this.#render()
  }
  #finish(id,ok){
    this.#state.set(id,ok?'ready':'error')
    if(fontRoles.some(({key})=>this.#current[key]===id))this.#render()
  }
}
