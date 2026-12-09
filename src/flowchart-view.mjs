import {parseFlowchart,layoutFlowchart} from './flowchart-model.mjs'
const ns='http://www.w3.org/2000/svg',shellSelector='[data-note-flowchart]'
const textElement=(tag,cls,text)=>{
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text)n.textContent=text
 return n
}
const svg=(tag,attrs={},text='')=>{
 const n=document.createElementNS(ns,tag)
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v)
 if(text)n.textContent=text
 return n
}
const escape=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
export function flowchartPlaceholder(source){
 return '<div class="flowchart-shell" data-note-flowchart><pre>'+escape(source)+'</pre></div>'
}
export function installFlowchartFence(md){
 const prior=md.renderer.rules.fence
 md.renderer.rules.fence=(tokens,i,options,env,self)=>tokens[i].info.trim()==='mermaid'?flowchartPlaceholder(tokens[i].content):prior(tokens,i,options,env,self)
}
function wrap(s,max=24){
 const lines=[]
 let line='',units=0
 for(const c of s){
  const w=/^[\x00-\x7f]$/.test(c)?1:2
  if(units+w>max&&line){lines.push(line);line='';units=0}
  line+=c;units+=w
 }
 if(line)lines.push(line)
 return lines
}
export function mountFlowchart(host,source,{editable=false,owner=null}={}){
 let graph
 try{graph=parseFlowchart(source)}catch(e){
  const status=textElement('p','flowchart-warning',e.message)
  status.setAttribute('role','status')
  host.replaceChildren(status,textElement('pre','flowchart-raw',source))
  return false
 }
 const l=layoutFlowchart(graph),card=textElement('figure','flowchart-card')
 card.setAttribute('contenteditable','false')
 const fig=textElement('figcaption','flowchart-caption','流程图')
 card.append(fig)
 if(editable&&owner){
  const reveal=textElement('button','btn flowchart-source-button',owner.classList.contains('flowchart-editing')?'收起流程图源码':'编辑流程图源码')
  const update=()=>{
   const expanded=owner.classList.contains('flowchart-editing')
   reveal.textContent=expanded?'收起流程图源码':'编辑流程图源码'
   reveal.setAttribute('aria-expanded',String(expanded))
  }
  reveal.type='button'
  reveal.onclick=()=>{owner.classList.toggle('flowchart-editing');update();if(owner.classList.contains('flowchart-editing'))owner.querySelector('.cm-content')?.focus()}
  update()
  fig.append(reveal)
 }
 const diagram=svg('svg',{class:'flowchart-svg',viewBox:'0 0 '+l.width+' '+l.height,role:'img','aria-label':'流程图'})
 const lineGroup=svg('g'),shapeGroup=svg('g'),edgeLabels=svg('g')
 diagram.append(lineGroup,shapeGroup,edgeLabels)
 for(const edge of l.edges){
  const pts=edge.pts.filter((p,i,a)=>!i||p[0]!==a[i-1][0]||p[1]!==a[i-1][1])
  if(pts.length<2)continue
  lineGroup.append(svg('polyline',{class:'flowchart-line',points:pts.map(p=>p.join(',')).join(' ')}))
  const [[x0,y0],[x,y]]=pts.slice(-2),d=Math.hypot(x-x0,y-y0),ux=(x-x0)/d,uy=(y-y0)/d
  lineGroup.append(svg('polygon',{class:'flowchart-arrow',points:[[x,y],[x-10*ux-4*uy,y-10*uy+4*ux],[x-10*ux+4*uy,y-10*uy-4*ux]].map(p=>p.join(',')).join(' ')}))
  if(edge.label){
   const m=pts.length===2?0:Math.floor((pts.length-1)/2),[mx,my]=pts[m],[nx,ny]=pts[m+1],lines=wrap(edge.label,20)
   const labelText=svg('text',{class:'flowchart-edge-label',x:(mx+nx)/2+(mx===nx?6:0),y:(my+ny)/2-5,'text-anchor':mx===nx?'start':'middle'})
   lines.forEach((t,i)=>labelText.append(svg('tspan',{x:(mx+nx)/2+(mx===nx?6:0),dy:i?13:0},t)))
   edgeLabels.append(labelText)
  }
 }
 for(const n of l.nodes){
  const {x,y,w,h}=n
  const attrs={class:'flowchart-node flowchart-'+n.shape}
  shapeGroup.append(n.shape==='decision'?
   svg('polygon',{...attrs,points:[[x+w/2,y],[x+w,y+h/2],[x+w/2,y+h],[x,y+h/2]].map(p=>p.join(',')).join(' ')}):
   svg('rect',{...attrs,x,y,width:w,height:h,rx:n.shape==='terminal'?28:10}))
  const text=svg('text',{class:'flowchart-node-label',x:x+w/2,y:y+h/2+4,'text-anchor':'middle'})
  const lines=wrap(n.label,n.shape==='decision'?Math.floor(w/9):Math.floor(w/7))
  text.setAttribute('y',String(y+h/2+4-(lines.length-1)*7))
  lines.forEach((t,i)=>text.append(svg('tspan',{x:x+w/2,dy:i?14:0},t)))
  shapeGroup.append(text)
 }
 card.append(diagram)
 host.replaceChildren(card)
 return true
}
export function watchFlowcharts(root){
 const seen=new WeakSet(),pending=new Set()
 const viewport=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){viewport.unobserve(e.target);pending.delete(e.target);paint(e.target)}
 },{rootMargin:'180px'}):null
 function paint(shell){
  if(!root.contains(shell))return
  const source=shell.querySelector(':scope > pre')?.textContent
  if(source==null)return
  const owner=shell.closest('.milkdown-code-block')
  if(owner&&mountFlowchart(shell,source,{editable:true,owner}))owner.classList.add('flowchart-owner')
  else owner?.classList.remove('flowchart-owner','flowchart-editing')
  if(!owner)mountFlowchart(shell,source)
 }
 function observe(el){
  if(!el.matches(shellSelector)||seen.has(el))return
  seen.add(el)
  if(!viewport){paint(el);return}
  if(pending.size>=100){el.prepend(textElement('p','flowchart-warning','流程图较多，以下保留源码。'));return}
  pending.add(el);viewport.observe(el)
 }
 function find(el){
  if(el.nodeType!==1)return
  observe(el);el.querySelectorAll(shellSelector).forEach(observe)
 }
 const observer=new MutationObserver(records=>{
  for(const shell of pending)if(!root.contains(shell)){pending.delete(shell);viewport?.unobserve(shell)}
  for(const record of records){
   for(const node of record.addedNodes)find(node)
   const owner=record.target.nodeType===1&&record.target.closest('.flowchart-owner')
   if(owner&&!owner.querySelector(shellSelector))owner.classList.remove('flowchart-owner','flowchart-editing')
  }
 })
 observer.observe(root,{subtree:true,childList:true});find(root)
 return ()=>{observer.disconnect();viewport?.disconnect();pending.clear()}
}
