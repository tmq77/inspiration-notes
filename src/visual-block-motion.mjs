import {insertHrInputRule} from '@milkdown/kit/preset/commonmark'
import {InputRule} from '@milkdown/kit/prose/inputrules'
import {Plugin,PluginKey,Selection,NodeSelection} from '@milkdown/kit/prose/state'
import {Decoration,DecorationSet} from '@milkdown/kit/prose/view'
import {$inputRule,$prose} from '@milkdown/kit/utils'
import './visual-block-motion.css'

const key=new PluginKey('note-block-motion')
const kinds={hr:'divider',blockquote:'quote',heading:'soft',bullet_list:'soft',ordered_list:'soft'}
const effects=new Set(['note-divider-enter','note-quote-enter','note-block-enter'])
const dividerInput=$inputRule(()=>new InputRule(/^(?:---|___\s|\*\*\*\s)$/,(state)=>{
  const {$cursor}=state.selection
  if(!$cursor||$cursor.parent.type.name!=='paragraph'||$cursor.parentOffset!==$cursor.parent.content.size)return null
  const from=$cursor.before(),to=$cursor.after(),$from=state.doc.resolve(from)
  const {hr,paragraph}=state.schema.nodes,i=$from.index()
  if(!$from.parent.canReplaceWith(i,i+1,hr))return null
  const tr=state.tr.replaceWith(from,to,hr.create())
  let target=Selection.findFrom(tr.doc.resolve(from+1),1,true)
  if(!target){
    const $after=tr.doc.resolve(from+1),index=$after.index()
    if(!$after.parent.canReplaceWith(index,index,paragraph))return null
    tr.insert(from+1,paragraph.create())
    target=Selection.findFrom(tr.doc.resolve(from+1),1,true)
  }
  return target?tr.setSelection(target):null
}))
// CSS margins between top-level blocks are outside the cell's editable DOM.
function tableGapSelection(view,event){
  if(event.target!==view.dom)return null
  const {clientX:x,clientY:y}=event
  for(const table of view.dom.querySelectorAll(':scope > .milkdown-table-block')){
    const box=table.getBoundingClientRect()
    if(y<box.top)break
    if(!box.width||!box.height||x<box.left||x>box.right||y<box.bottom||y-box.bottom>48)continue
    const next=table.nextElementSibling?.getBoundingClientRect()
    if(next?.height&&y>=next.top)continue
    const hint=view.posAtDOM(table,0)
    const at=[hint,hint-1].find(pos=>pos>=0&&view.state.doc.nodeAt(pos)?.type.name==='table'&&view.nodeDOM(pos)===table)
    if(at==null)continue
    const end=at+view.state.doc.nodeAt(at).nodeSize
    const selection=Selection.findFrom(view.state.doc.resolve(end),-1,true)
    if(selection?.head>at&&selection.head<end)return selection
  }
  return null
}

function selectAtPointer(view,event,target){
  if(!target)return false
  event.preventDefault()
  const pane=view.dom.closest('.pane'),top=pane?.scrollTop
  view.dispatch(view.state.tr.setSelection(target))
  view.focus()
  if(pane&&pane.scrollTop!==top)pane.scrollTop=top
  return true
}

const motion=$prose(()=>new Plugin({
  key,
  filterTransaction(tr){
    // Milkdown schedules a paragraph selection one frame after a cell click.
    // Keep the browser's caret so the next keystroke cannot replace the cell.
    if(tr.docChanged||!tr.selectionSet||!(tr.selection instanceof NodeSelection))return true
    const {node,$from}=tr.selection
    if(node.type.name!=='paragraph')return true
    return !['table_cell','table_header'].includes($from.parent.type.name)
  },
  state:{
    init:()=>DecorationSet.empty,
    apply(tr,old,previous){
      if(tr.getMeta(key)==='clear')return DecorationSet.empty
      if(!tr.docChanged)return old
      const pending=old.map(tr.mapping,tr.doc)
      const cursor=previous.selection.$cursor
      if(!cursor||cursor.parent.type.name!=='paragraph'||cursor.parent.content.size>64)return pending
      const at=tr.mapping.map(cursor.before(),-1),block=tr.doc.nodeAt(at),kind=kinds[block?.type.name]
      if(!kind||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches||!previous.plugins.some(p=>p.spec.isInputRules&&tr.getMeta(p)?.transform===tr))return pending
      return DecorationSet.create(tr.doc,[Decoration.node(at,at+block.nodeSize,{class:'note-fresh-block note-fresh-'+kind})])
    }
  },
  props:{
    decorations:state=>key.getState(state),
    handleDOMEvents:{
      mousedown(view,event){
        if(event.button!==0||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||!view.editable)return false
        const divider=event.target.closest?.('hr')
        if(!divider)return selectAtPointer(view,event,tableGapSelection(view,event))
        if(!view.dom.contains(divider))return false
        const hint=view.posAtDOM(divider,0)
        const at=[hint,hint-1].find(pos=>pos>=0&&view.state.doc.nodeAt(pos)?.type.name==='hr'&&view.nodeDOM(pos)===divider)
        if(at==null)return false
        return selectAtPointer(view,event,Selection.findFrom(view.state.doc.resolve(at+1),1,true)??Selection.findFrom(view.state.doc.resolve(at),-1,true))
      },
      animationend(view,event){
        const current=effects.has(event.animationName)&&key.getState(view.state)?.find()[0]
        if(current&&view.nodeDOM(current.from)===event.target) view.dispatch(view.state.tr.setMeta(key,'clear'))
        return false
      }
    }
  }
}))
export async function installVisualBlockMotion(crepe){
  await crepe.editor.remove(insertHrInputRule)
  crepe.editor.use(dividerInput).use(motion)
}
