import {rankNotes} from './note-navigation.mjs'

export function filteredNoteTree(paths,query,limit=320){
  const selected=rankNotes(paths,query),root=new Map()
  for(const rel of selected.slice(0,limit)){
    const parts=rel.split('/')
    let branch=root,folder=''
    for(const [i,name] of parts.entries()){
      const full=folder+name,isFile=i===parts.length-1
      if(!branch.has(name))branch.set(name,{name,rel:full,type:isFile?'file':'dir',children:new Map()})
      branch=branch.get(name).children
      folder=full+'/'
    }
  }
  const rows=[]
  function visit(branch,depth){
    const list=[...branch.values()].sort((a,b)=>Number(b.type==='dir')-Number(a.type==='dir')||a.name.localeCompare(b.name,undefined,{numeric:true}))
    for(const {rel,name,type,children} of list){
      rows.push({rel,name,type,depth})
      if(children.size)visit(children,depth+1)
    }
  }
  visit(root,0)
  return {count:selected.length,rows,truncated:selected.length>limit}
}
