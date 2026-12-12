import { Draft } from './draft.mjs'
const imageTypes={png:'image/png',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp'}
export function serializeBackup(d,refs){
  return {
    base:d.base,text:d.text,version:d.version,mode:d.mode,...(d.identity?{identity:d.identity}:{}),
    images:[...d.images.values()].filter(a=>refs?.has(a.src)).map(a=>({name:a.name,data:a.preview.slice(a.preview.indexOf(',')+1)}))
  }
}
export function fromBackup(saved){
  const d=new Draft({text:saved.base,version:saved.version,identity:saved.identity})
  d.edit(saved.text);d.setMode(saved.mode)
  for(const a of saved.images){
    const src='assets/'+a.name
    const bytes=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0))
    d.images.set(src,{name:a.name,src,bytes,preview:'data:'+imageTypes[a.name.split('.').at(-1)]+';base64,'+a.data})
  }
  return d
}
const key=(project,rel)=>JSON.stringify([project,rel])
export class DraftBackups{
  #states=new Map()
  #write
  #remove
  #snapshot
  #delay
  #onError
  #onChange
  constructor({write,remove,snapshot,delay=650,onError=()=>{},onChange=()=>{}}){
    this.#onChange=onChange
    this.#write=write;this.#remove=remove;this.#snapshot=snapshot;this.#delay=delay;this.#onError=onError
  }
  #state(project,rel){
    const id=key(project,rel)
    if(!this.#states.has(id))this.#states.set(id,{project,rel,revision:0,done:0,desired:null,tail:Promise.resolve(true),job:null,started:0})
    return this.#states.get(id)
  }
  stateFor(project,rel,d){
    const s=this.#states.get(key(project,rel))
    if(!d?.dirty||s?.desired!=='write'||s.draft!==d)return null
    if(s.done===s.revision)return 'saved'
    return s.failed===s.revision?'failed':'pending'
  }
  observe(project,rel,d,protectedBackup=false){
    if(!project||!rel||!d||protectedBackup)return
    const previous=this.#states.get(key(project,rel))
    if(!d.dirty){
      if(previous?.desired==='write')void this.discard(project,rel)
      return
    }
    const s=previous??this.#state(project,rel),same=s.desired==='write'&&s.draft===d&&
      s.text===d.text&&s.base===d.base&&s.version===d.version&&s.identity===d.identity&&s.mode===d.mode&&s.images===d.images.size
    if(same)return
    clearTimeout(s.timer)
    s.desired='write';s.draft=d;s.text=d.text;s.base=d.base;s.version=d.version;s.identity=d.identity;s.mode=d.mode;s.images=d.images.size;s.revision++
    if(!s.started)s.started=Date.now()
    s.timer=setTimeout(()=>void this.#queue(s),Math.min(this.#delay,Math.max(0,2200-(Date.now()-s.started))))
  }
  discard(project,rel){
    const s=this.#state(project,rel)
    if(s.desired!=='remove'){
      s.revision++;s.desired='remove';s.draft=s.text=s.base=null
    }
    return this.#queue(s)
  }
  #queue(s){
    clearTimeout(s.timer);s.started=0
    const rev=s.revision
    if(s.done===rev)return Promise.resolve(true)
    if(s.job?.rev===rev)return s.job.promise
    const promise=s.tail.then(async()=>{
      if(rev!==s.revision)return true
      try{
        if(s.desired==='write')await this.#write(s.project,s.rel,this.#snapshot(s.draft))
        else await this.#remove(s.project,s.rel)
        s.done=rev;s.error=null
        return true
      }catch(e){
        if(rev===s.revision){
          s.failed=rev
          if(s.error!==e.message){s.error=e.message;this.#onError(e)}
        }
        return false
      }
    }).finally(()=>{
      if(s.job?.rev===rev)s.job=null
      if(rev===s.revision)this.#onChange(s.project,s.rel)
    })
    s.job={rev,promise};s.tail=promise
    return promise
  }
  async flush(){
    const jobs=[...this.#states.values()].filter(s=>s.desired).map(s=>this.#queue(s))
    return (await Promise.all(jobs)).every(Boolean)
  }
}
