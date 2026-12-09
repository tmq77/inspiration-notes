export const minSplit=28,maxSplit=72
export const paperWidths=Object.freeze({narrow:'窄版',normal:'标准',wide:'宽版'})
export const defaultView=Object.freeze({width:'normal',ratio:50})
export function splitRatio(n){
  return typeof n==='number'&&Number.isFinite(n)?Math.max(minSplit,Math.min(maxSplit,Math.round(n))):50
}
function normalizeView(v){
  return {width:Object.hasOwn(paperWidths,v?.width)?v.width:defaultView.width,ratio:splitRatio(v?.ratio)}
}
const key='inspiration.view.v1'
export class ViewPreference{
  #store
  #current=defaultView
  constructor(store){
    this.#store=store
    try{this.#current=normalizeView(JSON.parse(store?.getItem(key)??'null'))}catch{}
  }
  get current(){return {...this.#current}}
  save(next){
    this.#current=normalizeView(next)
    try{this.#store?.setItem(key,JSON.stringify(this.#current))}catch{}
  }
}
