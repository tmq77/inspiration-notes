import {saveBatch} from './save-batch.mjs'

// Current note and Save All use the same flush, snapshot and publication steps.
// Edits made while the disk is busy remain dirty against the captured snapshot.
export function createEditorSaves({context,tabs,externalChanges,flush,assets,write,onSaving,onSaved}){
  const errors=new WeakMap()
  let saving=false
  async function publish(project,tab,snapshot){
    const {draft,rel,text,images,version,identity}=snapshot
    try{
      if(tab.draft!==draft||tab.rel!==rel||draft.version!==version||draft.identity!==identity||
        ['missing','replaced','unreadable'].includes(externalChanges.get(draft))){
        throw Object.assign(new Error('原文件已变动，未覆盖。请查看磁盘版本或另存为副本。'),{code:'CONFLICT'})
      }
      const staged=assets({images},text)
      const result=await write(project.id,rel,version,text,staged,identity)
      for(const asset of staged){
        const src='assets/'+asset.name
        if(draft.images.get(src)===images.get(src))draft.images.delete(src)
      }
      draft.saved(text,result.version,result.identity)
    }catch(error){
      errors.set(draft,error?.message||'无法保存。')
      throw error
    }
    externalChanges.delete(draft)
    errors.delete(draft)
    onSaved(project,tab)
  }

  async function run(all){
    const {project,draft,rel,canSave}=context()
    if(saving||!canSave||!project||!flush())return null
    const tab=tabs.find(project.id,rel)
    if(!all&&(!draft?.dirty||tab?.draft!==draft))return null
    const rows=all?tabs.dirty(project.id):[tab]
    if(!rows.length)return null
    const snapshots=new Map()
    for(const row of rows){
      const {text,version,identity,images}=row.draft
      snapshots.set(row,{rel:row.rel,draft:row.draft,text,version,identity,images:new Map(images)})
    }
    saving=true
    try{
      onSaving(true)
      return await saveBatch(rows,row=>publish(project,row,snapshots.get(row)))
    }finally{
      saving=false
      onSaving(false)
    }
  }
  return {current:()=>run(false),all:()=>run(true),errorFor:draft=>errors.get(draft)}
}
