const key='inspiration.note-navigation.v1'
const limits={recent:30,favorites:200,history:120}
const parentParts=rel=>rel.split('/').slice(0,-1)
const noteName=rel=>rel.split('/').at(-1)
const fold=s=>s.normalize('NFKC').toLocaleLowerCase()
const validPart=s=>Boolean(s)&&s!=='.'&&s!=='..'&&!/[<>:"/\\|?*\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)&&s.length<=255
const validPath=s=>typeof s==='string'&&s.length<=4096&&/\.md$/i.test(s)&&s.split('/').every(validPart)
const distinct=(xs,n)=>[...new Set(xs)].slice(0,n)
function list(xs,max){return distinct(Array.isArray(xs)?xs.filter(validPath):[],max)}
function bounded(items,max){if(items.length>max)items.splice(0,items.length-max)}
export class NoteNavigation {
 #store
 #data=new Map()
 #history=new Map()
 constructor(storage){
  this.#store=storage
  try{
   const raw=JSON.parse(storage?.getItem(key)??'{}')
   for(const [id,v] of Object.entries(raw??{}).slice(0,250)){
    this.#data.set(id,{recent:list(v?.recent,limits.recent),favorites:list(v?.favorites,limits.favorites)})
   }
  }catch{}
 }
 #dataOf(id){
  if(!this.#data.has(id))this.#data.set(id,{recent:[],favorites:[]})
  return this.#data.get(id)
 }
 #persist(){
  try{this.#store?.setItem(key,JSON.stringify(Object.fromEntries(this.#data)))}catch{}
 }
 recent(id){return [...(this.#data.get(id)?.recent??[])]}
 favorites(id){return [...(this.#data.get(id)?.favorites??[])]}
 toggleFavorite(id,rel){
  if(!id||!validPath(rel))return false
  const d=this.#dataOf(id),has=d.favorites.includes(rel)
  d.favorites=has?d.favorites.filter(x=>x!==rel):distinct([rel,...d.favorites],limits.favorites)
  this.#persist()
  return !has
 }
 containsFavorite(id,rel){return this.#data.get(id)?.favorites.includes(rel)??false}
 visit(id,rel,index){
  if(!id||!validPath(rel))return
  const d=this.#dataOf(id)
  if(d.recent[0]!==rel){d.recent=distinct([rel,...d.recent],limits.recent);this.#persist()}
  if(!this.#history.has(id))this.#history.set(id,{items:[],index:-1})
  const h=this.#history.get(id)
  if(Number.isInteger(index)&&h.items[index]?.rel===rel){h.index=index;return}
  if(h.items[h.index]?.rel===rel)return
  h.items.splice(h.index+1)
  h.items.push({rel,bookmark:null})
  bounded(h.items,limits.history);h.index=h.items.length-1
 }
 mark(id,mark){
  const h=this.#history.get(id),record=h?.items[h.index]
  if(record?.rel===mark?.rel&&record)record.bookmark={...mark}
 }
 peek(id,delta){
  const h=this.#history.get(id)
  const i=h?h.index+delta:-1,row=h?.items[i]
  return row?{rel:row.rel,bookmark:row.bookmark,index:i}:null
 }
 remap(id,old,next){
  if(!this.#data.has(id)&&!this.#history.has(id))return
  const move=file=>file===old||file.startsWith(old+'/')?next+file.slice(old.length):file
  const d=this.#data.get(id),h=this.#history.get(id)
  if(d){
   d.recent=distinct(d.recent.map(move),limits.recent);d.favorites=distinct(d.favorites.map(move),limits.favorites)
   this.#persist()
  }
  for(const item of h?.items??[]){
   item.rel=move(item.rel)
   if(item.bookmark)item.bookmark={...item.bookmark,rel:item.rel}
  }
 }
}
export function rankNotes(paths,raw){
 const query=fold(raw.trim()),tokens=query.split(/\s+/).filter(Boolean)
 const hits=[]
 for(const rel of paths){
  if(!validPath(rel))continue
  const path=fold(rel),name=fold(noteName(rel)),stem=name.replace(/\.md$/,'')
  if(!tokens.every(t=>path.includes(t)))continue
  let score=0
  if(stem===query||name===query)score=0
  else if(stem.startsWith(query))score=1
  else if(name.includes(query))score=2
  else if(tokens.every(t=>name.includes(t)))score=3
  else if(path.startsWith(query))score=4
  else score=5
  hits.push({rel,score})
 }
 return hits.sort((a,b)=>a.score-b.score).map(x=>x.rel)
}
const quote=s=>encodeURIComponent(s).replace(/[!'()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase())
function noteRelativeHref(from,to){
 if(!validPath(from)||!validPath(to))return null
 const a=parentParts(from),b=to.split('/')
 let same=0
 while(same<a.length&&a[same]===b[same])same++
 const path=[...Array(a.length-same).fill('..'),...b.slice(same).map(quote)].join('/')
 return path.startsWith('../')?path:'./'+path
}
export function headingHref(from,to,heading){
 const file=noteRelativeHref(from,to)
 if(!file||typeof heading!=='string')return null
 return (from===to&&heading?'':file)+(heading?'#'+quote(heading):'')
}
export function makeNoteLink(from,to){
 const href=noteRelativeHref(from,to)
 if(!href)return null
 const title=noteName(to).slice(0,-3).replace(/[\[\]\\]/g,ch=>'\\'+ch)
 return '['+title+']('+href+')'
}
export function resolveNoteLink(from,raw){
 if(!validPath(from)||typeof raw!=='string'||raw.length>16000)return null
 const url=raw.split('#',1)[0]
 if(!url||url.startsWith('/')||url.includes('\\')||url.includes(':')||url.includes('?'))return null
 const stack=parentParts(from)
 for(const segment of url.split('/')){
  let part
  try{part=decodeURIComponent(segment)}catch{return null}
  if(part==='..'){if(!stack.length)return null;stack.pop()}
  else if(part!=='.'){if(!validPart(part))return null;stack.push(part)}
 }
 const result=stack.join('/')
 return validPath(result)?result:null
}

export function parseNoteDestination(from,raw){
 if(!validPath(from)||typeof raw!=='string'||raw.length>16000)return null
 const i=raw.indexOf('#')
 let heading=''
 try{if(i>=0)heading=decodeURIComponent(raw.slice(i+1))}catch{return null}
 const file=raw.startsWith('#')?from:resolveNoteLink(from,raw)
 return file?{file,heading}:null
}
