const within=(file,path)=>file===path||file.startsWith(path+'/')
export class TabBook {
  #sessions=new Map()
  #seq=0
  #session(project){
    if(!this.#sessions.has(project))this.#sessions.set(project,{tabs:[],active:null})
    return this.#sessions.get(project)
  }
  hasSession(project){return this.#sessions.has(project)}
  list(project){return this.#sessions.get(project)?.tabs??[]}
  find(project,rel){return this.list(project).find(tab=>tab.rel===rel)}
  active(project){return this.#sessions.get(project)?.active??null}
  open(project,rel,draft){
    const session=this.#session(project)
    let tab=this.find(project,rel)
    if(!tab){
      tab={id:++this.#seq,project,rel,draft,mark:null}
      session.tabs.push(tab)
    }else tab.draft=draft
    return session.active=tab
  }
  activate(project,tab){
    if(this.list(project).includes(tab))this.#session(project).active=tab
  }
  close(project,tab){
    const s=this.#sessions.get(project),i=s?.tabs.indexOf(tab)??-1
    if(i<0)return
    s.tabs.splice(i,1)
    if(s.active===tab)s.active=s.tabs[i]??s.tabs[i-1]??null
  }
  dirty(project){
    const tabs=project===undefined?[...this.#sessions.values()].flatMap(s=>s.tabs):this.list(project)
    return tabs.filter(tab=>tab.draft.dirty)
  }
  affected(project,path){return this.list(project).filter(tab=>within(tab.rel,path))}
  remap(project,from,to){
    for(const tab of this.affected(project,from)){
      tab.rel=to+tab.rel.slice(from.length)
      if(tab.mark)tab.mark={...tab.mark,rel:tab.rel}
    }
  }
}
export function tabCaption(tab,all){
  const parts=tab.rel.split('/'),name=parts.pop()
  const peers=all.filter(other=>other!==tab&&other.rel.split('/').at(-1)===name)
  if(!peers.length)return ''
  if(!parts.length)return '根目录'
  const suffix=(folders,count)=>folders.slice(-count).join('/')
  for(let i=1;i<=parts.length;i++){
    const key=suffix(parts,i)
    if(peers.every(({rel})=>suffix(rel.split('/').slice(0,-1),i)!==key))return key
  }
  return parts.join('/')
}
