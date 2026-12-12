const fs=require('node:fs/promises')
const path=require('node:path')

const MB=1024*1024
const invalid=()=>Object.assign(new Error('搜索条件无效，请输入 1 到 180 个字符。'),{code:'INVALID'})
const signature=s=>[s.dev,s.ino,s.birthtimeNs,s.ctimeNs,s.mtimeNs,s.size].join(':')
const batchSize=8

// Only the active project's Markdown is cached. It is never a write source.
class ProjectSearch{
  #workspace
  #cache=new Map()
  #weight=0
  #scope
  #active
  #cacheBytes
  #scanBytes
  constructor(workspace,{cacheBytes=48*MB,scanBytes=128*MB}={}){
    this.#workspace=workspace
    this.#cacheBytes=cacheBytes
    this.#scanBytes=scanBytes
  }
  cancel(){this.#active?.abort()}
  #drop(rel){
    const entry=this.#cache.get(rel)
    if(entry){
      this.#cache.delete(rel)
      this.#weight-=entry.weight
    }
  }
  #remember(rel,entry){
    this.#drop(rel)
    if(entry.weight>this.#cacheBytes)return
    while(this.#weight+entry.weight>this.#cacheBytes)this.#drop(this.#cache.keys().next().value)
    this.#cache.set(rel,entry)
    this.#weight+=entry.weight
  }
  async #text(id,rel,stamp,signal){
    const old=this.#cache.get(rel)
    if(old?.stamp===stamp&&Date.now()-old.checkedAt<60000){
      this.#remember(rel,old)
      return old.text
    }
    // Only Workspace.read opens content; it checks the path and encoding and
    // enforces the same maximum file size as the editor.
    const {text}=await this.#workspace.read(id,rel)
    signal.throwIfAborted()
    this.#remember(rel,{text,stamp,checkedAt:Date.now(),weight:text.length*2+rel.length*2+192})
    return text
  }
  async search(id,query,exclude=[]){
    if(typeof query!=='string'||!query.trim()||query.length>180||/[\0\r\n]/.test(query)||
      !Array.isArray(exclude)||exclude.length>20000||exclude.some(x=>typeof x!=='string'||x.length>4096))throw invalid()
    this.cancel()
    const task=new AbortController()
    this.#active=task
    try{return await this.#scan(id,query.trim(),new Set(exclude),task.signal)}
    finally{if(this.#active===task)this.#active=null}
  }
  async #scan(id,query,exclude,signal){
    const {firstMatch,literalMatch,resultLimit}=await import('./project-match.mjs')
    const pattern=literalMatch(query)
    const root=await this.#workspace.resolve(id,'','dir')
    signal.throwIfAborted()
    const listing=await this.#workspace.notePaths(id,{cached:true,signal})
    signal.throwIfAborted()
    const paths=listing.paths.filter(rel=>!exclude.has(rel))
    if(this.#scope?.id!==id||this.#scope.root!==root){
      this.#cache.clear();this.#weight=0;this.#scope={id,root}
    }else{
      const visible=new Set(paths)
      for(const rel of this.#cache.keys())if(!visible.has(rel))this.#drop(rel)
    }
    const result={items:[],total:0,scanned:0,skipped:0,truncated:listing.truncated}
    let remaining=this.#scanBytes
    // Bounded concurrency, stable filename order and a cancellation point
    // between each batch, including on a fully warm cache.
    for(let i=0;i<paths.length;i+=batchSize){
      const batch=paths.slice(i,i+batchSize)
      const stats=await Promise.all(batch.map(rel=>fs.lstat(path.join(root,rel),{bigint:true}).catch(()=>null)))
      signal.throwIfAborted()
      const hits=await Promise.all(batch.map(async(rel,j)=>{
        const stat=stats[j]
        if(!stat?.isFile()||stat.size>8*MB){
          this.#drop(rel);result.skipped++;return null
        }
        if(stat.size>remaining){result.truncated=true;return null}
        remaining-=Number(stat.size)
        let text
        try{text=await this.#text(id,rel,signature(stat),signal)}
        catch(error){
          signal.throwIfAborted()
          this.#drop(rel);result.skipped++;return null
        }
        signal.throwIfAborted()
        result.scanned++
        // Once the visible list is full, count hits without building excerpts.
        if(result.items.length>=resultLimit)return pattern.test(text)
        return firstMatch(pattern,rel,text)
      }))
      signal.throwIfAborted()
      for(const hit of hits){
        if(!hit)continue
        result.total++
        if(result.items.length<resultLimit)result.items.push(hit)
      }
      if(!remaining&&i+batchSize<paths.length){result.truncated=true;break}
    }
    return result
  }
}
module.exports={ProjectSearch}
