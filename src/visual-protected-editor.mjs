import './visual-protected-editor.css'
import {$nodeSchema,$prose,$remark} from '@milkdown/kit/utils'
import {Plugin,PluginKey} from '@milkdown/kit/prose/state'
import {trackProtectedBlocks,mapProtectedBlocks} from './visual-protected-transactions.mjs'

export function installVisualProtectedEditor(crepe,plan,render,onBlocked=()=>{}){
  const name='inspiration_protected_block'
  const blocks=new Map(plan.blocks.map(block=>[block.key,block]))
  const toAtom=$remark('inspirationProtectedBlock',()=>()=>tree=>{
    tree.children=tree.children.map(node=>node.type==='code'&&node.lang===plan.language&&blocks.has(node.value)
      ?{...node,type:'inspirationProtectedBlock'}:node)
  })
  const schema=$nodeSchema(name,()=>({
    group:'block',atom:true,isolating:true,selectable:false,draggable:false,
    attrs:{key:{}},
    toDOM(node){
      const box=document.createElement('div')
      box.className='visual-protected-block'
      box.contentEditable='false'
      box.setAttribute('aria-label','保留原文的内容块')
      const block=blocks.get(node.attrs.key)
      if(block)render(box,block.raw)
      if(!box.textContent.trim()&&!box.children.length)box.classList.add('visual-protected-empty')
      return box
    },
    parseMarkdown:{match:node=>node.type==='inspirationProtectedBlock',
      runner:(state,node,type)=>state.addNode(type,{key:node.value})},
    toMarkdown:{match:node=>node.type.name===name,
      runner:(state,node)=>state.addNode('code',undefined,node.attrs.key,{lang:plan.language})}
  }))
  const key=new PluginKey('guard-original-blocks')
  let cached
  const guard=$prose(()=>new Plugin({
    key,
    state:{
      init:(_options,state)=>trackProtectedBlocks(state.doc,name),
      apply:(tr,positions)=>cached?.tr===tr?cached.value:mapProtectedBlocks(tr,positions,name)??positions
    },
    filterTransaction(tr,state){
      if(!tr.docChanged)return true
      cached={tr,value:mapProtectedBlocks(tr,key.getState(state),name)}
      if(!cached.value)onBlocked()
      return Boolean(cached.value)
    }
  }))
  crepe.editor.use(toAtom).use(schema).use(guard)
}
