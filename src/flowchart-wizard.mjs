import {flowTemplates,serializeFlowchart} from './flowchart-model.mjs'
import {mountFlowchart} from './flowchart-view.mjs'
import './flowchart.css'

const element=(tag,label='',cls='')=>{
 const n=document.createElement(tag)
 if(label)n.textContent=label
 if(cls)n.className=cls
 return n
}
const button=(label,action,solid=false)=>{
 const b=element('button',label,solid?'btn solid':'btn')
 b.type='button';b.onclick=action;return b
}
function select(items,value,label,change){
 const x=element('select')
 x.setAttribute('aria-label',label)
 for(const [id,name] of items){
  const o=element('option',name);o.value=id;x.append(o)
 }
 x.value=value
 x.onchange=()=>change(x.value)
 return x
}
function field(value,label,callback){
 const x=element('input')
 x.type='text';x.value=value;x.maxLength=64;x.setAttribute('aria-label',label)
 x.oninput=()=>callback(x.value)
 return x
}
export function mountFlowchartWizard({onInsert,onClose=()=>{}}){
 const dialog=element('dialog','','flowchart-dialog'),h=element('h2','插入流程图')
 h.id='flowchart-title';dialog.setAttribute('aria-labelledby',h.id)
 const caption=element('p','从模板开始，改节点和连线。保存为标准 Mermaid 流程图代码块。','flowchart-dialog-desc')
 const tabs=element('div','','flowchart-templates')
 const workbench=element('div','','flowchart-workbench')
 const controls=element('section','','flowchart-edit-area'),previewArea=element('section','','flowchart-sample')
 const dir=element('div','','flowchart-direction'),nodes=element('div'),edges=element('div')
 const preview=element('div')
 const details=element('details'),source=element('pre')
 details.append(element('summary','查看 Mermaid 源码'),source)
 const status=element('p','','flowchart-form-issue')
 status.setAttribute('role','status')
 const actions=element('div','','actions')
 let selected='',graph=null,valid=null
 const addNode=button('添加节点',()=>{
  const ids=new Set(graph.nodes.map(n=>n.id))
  let i=graph.nodes.length+1
  while(ids.has('N'+i))i++
  graph.nodes.push({id:'N'+i,label:'新步骤',shape:'step'})
  rows();nodes.lastElementChild?.querySelector('input')?.focus()
 })
 const addEdge=button('添加连线',()=>{
  const from=graph.nodes.at(-2)?.id??graph.nodes[0].id,to=graph.nodes.at(-1).id
  graph.edges.push({from,to,label:''})
  rows();edges.lastElementChild?.querySelector('select')?.focus()
 })
 const insert=button('插入流程图',async()=>{
  if(!valid)return
  insert.disabled=true
  try{
   if(await onInsert(valid)!==false)dialog.close()
   else status.textContent='无法在当前位置插入流程图。请在普通正文中操作。'
  }catch(e){status.textContent=e?.message||'无法插入流程图。'}
  finally{insert.disabled=!valid}
 },true)
 actions.append(button('取消',()=>dialog.close()),insert)
 controls.append(dir,element('h3','节点'),nodes,addNode,element('h3','连线'),edges,addEdge)
 previewArea.append(element('h3','即时预览'),preview,status,details)
 workbench.append(controls,previewArea)
 dialog.append(h,caption,tabs,workbench,actions);document.body.append(dialog)
 const templateBtns=flowTemplates.map(t=>{
  const b=button(t.name,()=>{
   if(selected!==t.id){
    load(t);b.focus()
   }
  })
  b.title=t.description;tabs.append(b);return b
 })
 function render(){
  try{
   valid=serializeFlowchart(graph)
   mountFlowchart(preview,valid)
   source.textContent=valid;status.textContent=''
  }catch(e){valid=null;preview.replaceChildren();source.textContent='';status.textContent=e.message}
  insert.disabled=!valid
 }
 function rows(){
  dir.replaceChildren(element('span','图形方向'),select([['TB','从上到下'],['LR','从左到右'],['RL','从右到左'],['BT','从下到上']],graph.direction,'图形方向',value=>{graph.direction=value;render()}))
  nodes.replaceChildren()
  edges.replaceChildren()
  const changeCaptions=()=>{
   const keys=new Map(graph.nodes.map(n=>[n.id,n.label.trim()||n.id]))
   for(const opt of edges.querySelectorAll('option'))opt.textContent=keys.get(opt.value)
  }
  for(const [i,n] of graph.nodes.entries()){
   const row=element('div','','flowchart-node-row')
   const label=field(n.label,'节点 '+(i+1)+' 名称',value=>{n.label=value.trim();changeCaptions();render()})
   const shape=select([['step','步骤'],['decision','判断'],['terminal','起止']],n.shape,'节点 '+(i+1)+' 形状',value=>{n.shape=value;render()})
   const remove=button('移除',()=>{
    graph.nodes=graph.nodes.filter(x=>x!==n)
    graph.edges=graph.edges.filter(x=>x.from!==n.id&&x.to!==n.id)
    rows();addNode.focus()
   })
   remove.disabled=graph.nodes.length===1;remove.setAttribute('aria-label','移除节点 '+(i+1))
   row.append(label,shape,remove);nodes.append(row)
  }
  const options=graph.nodes.map(n=>[n.id,n.label||n.id])
  for(const [i,e] of graph.edges.entries()){
   const row=element('div','','flowchart-edge-row')
   const remove=button('移除',()=>{graph.edges=graph.edges.filter(x=>x!==e);rows();addEdge.focus()})
   remove.setAttribute('aria-label','移除连线 '+(i+1))
   row.append(select(options,e.from,'连线 '+(i+1)+' 起点',v=>{e.from=v;render()}),
    select(options,e.to,'连线 '+(i+1)+' 终点',v=>{e.to=v;render()}),
    field(e.label,'连线 '+(i+1)+' 标签',v=>{e.label=v.trim();render()}),remove)
   edges.append(row)
  }
  addNode.disabled=graph.nodes.length>=24
  addEdge.disabled=graph.edges.length>=40
  render()
 }
 function load({id,graph:template}){
  selected=id;graph=structuredClone(template)
  templateBtns.forEach((b,i)=>b.setAttribute('aria-pressed',String(flowTemplates[i].id===selected)))
  rows()
 }
 dialog.addEventListener('close',onClose)
 return {
  isOpen:()=>dialog.open,
  open(){
   if(dialog.open)return
   load(flowTemplates[0]);dialog.showModal();templateBtns[0].focus()
  }
 }
}
