import {createVisualSyncQueue} from './visual-sync-queue.mjs'
import {inflateProtectedVisual} from './visual-protected-blocks.mjs'
import {joinVisualTags} from './visual-note-header.mjs'

// Read the editor at every transition, even before its delayed change event.
// Commit the Markdown and its document pointer together, after all checks pass.
export function createVisualSession({current,getDoc,blocked,onChange,onState=()=>{},onError=()=>{}}){
  const queue=createVisualSyncQueue({
    current,blocked,
    write(record){
      const doc=getDoc(record)
      if(doc!==record.syncedDoc){
        const body=inflateProtectedVisual(record.editor.getMarkdown(),record.protectedPlan)
        const text=joinVisualTags(record.visualHeader??'',body)
        if(text!==record.draft.text){
          record.draft.edit(text)
          onChange()
        }
        record.syncedDoc=doc
      }else if(!record.pendingPaint&&!record.syncError)return
      record.syncError=null
      record.pendingPaint=false
      onState()
    },
    onError(record,error){
      record.syncError=error
      onState()
      onError(error)
    }
  })
  function recoveryText(){
    const record=current()
    if(!record)return ''
    const doc=getDoc(record)
    const body=doc.textBetween(0,doc.content.size,'\n\n',node=>{
      if(node.type.name==='inspiration_protected_block'){
        return record.protectedPlan?.blocks.find(block=>block.key===node.attrs.key)?.raw??''
      }
      if(node.type.name==='hardbreak')return '\n'
      return node.attrs.alt||node.attrs.src||node.attrs.value||''
    })
    return joinVisualTags(record.visualHeader??'',body)
  }
  return {
    ...queue,recoveryText,
    note(record){
      if(!queue.note(record))return false
      record.pendingPaint=true
      return true
    },
    failed:record=>Boolean(record?.syncError)
  }
}
