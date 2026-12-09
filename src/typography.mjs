export const typographyFaces=Object.freeze([
  Object.freeze({id:'system',name:'系统默认'}),
  Object.freeze({id:'yuan',name:'975 圆体 SC'}),
  Object.freeze({id:'song',name:'思源宋体 SC'})
])
export const defaultTypography=Object.freeze({font:'system',size:15,lineHeight:1.83})
export const typographyLimits=Object.freeze({minSize:13,maxSize:26,minLeading:1.55,maxLeading:2.20})
function valid(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max}
export function normalizeTypography(value){
  const {minSize,maxSize,minLeading,maxLeading}=typographyLimits
  return {
    font:typographyFaces.some(f=>f.id===value?.font)?value.font:defaultTypography.font,
    size:valid(value?.size,minSize,maxSize)?Math.round(value.size):defaultTypography.size,
    lineHeight:valid(value?.lineHeight,minLeading,maxLeading)?Math.round(value.lineHeight*100)/100:defaultTypography.lineHeight
  }
}
export function sameTypography(a,b){return a.font===b.font&&a.size===b.size&&a.lineHeight===b.lineHeight}
export function renderTypography(value,root){
  const type=normalizeTypography(value)
  root.dataset.noteFont=type.font
  root.style.setProperty('--note-size',type.size+'px')
  root.style.setProperty('--note-leading',String(type.lineHeight))
}

// Only apply a bundled face after local loading succeeds. While it loads, size
// and leading still work, and a newer font choice invalidates the earlier result.
export class TypographyPreview{
  #load
  #paint
  #current=null
  #token=null
  #loaded=new Set(['system'])
  #phase='ready'
  constructor({load,paint}){this.#load=load;this.#paint=paint}
  #render(){
    const style=this.#phase==='ready'?this.#current:{...this.#current,font:'system'}
    this.#paint(style,this.#phase)
  }
  set(value){
    const next=normalizeTypography(value),previous=this.#current
    if(previous&&sameTypography(next,previous))return
    this.#current=next
    if(previous?.font===next.font){this.#render();return}
    this.#token=null
    if(this.#loaded.has(next.font)){this.#phase='ready';this.#render();return}
    const token={font:next.font}
    this.#token=token;this.#phase='loading';this.#render()
    let job
    try{job=this.#load(next.font)}catch(e){job=Promise.reject(e)}
    Promise.resolve(job).then(ok=>this.#finish(token,Boolean(ok)),()=>this.#finish(token,false))
  }
  #finish(token,ok){
    if(ok)this.#loaded.add(token.font)
    if(this.#token!==token)return
    this.#token=null;this.#phase=ok?'ready':'error';this.#render()
  }
}
