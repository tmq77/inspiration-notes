const maxNodes=24,maxEdges=40,maxSource=7500
const ident=/^[A-Za-z][A-Za-z0-9_]{0,23}$/
const label=s=>typeof s==='string'&&s.trim()===s&&Array.from(s).length<=48&&!/[<>{}\[\]()"|\\#\x00-\x1f\x7f]/u.test(s)
const syntax=(line)=>new Error('第 '+line+' 行不是支持的流程图语法；保留原文。')
const edgeMatch=/^(.*?)[ \t]*-->[ \t]*(?:\|([^|]+)\|[ \t]*)?(.*)$/
const nodeMatch=/^([A-Za-z][A-Za-z0-9_]{0,23})(?:(?:\["([^"]+)"\]|\[([^\]]+)\])|(?:\{"([^"]+)"\}|\{([^}]+)\})|(?:\("([^"]+)"\)|\(([^)]+)\)))?$/
export function parseFlowchart(source){
 if(typeof source!=='string'||source.length>maxSource)throw new Error('流程图源码太长。')
 const lines=source.trim().split(/\r?\n/),head=/^(?:flowchart|graph)\s+(TB|TD|LR|RL|BT)$/i.exec(lines[0])
 if(!head)throw syntax(1)
 const direction=head[1].toUpperCase().replace('TD','TB'),nodes=new Map(),edges=[]
 function node(raw,i){
  const m=nodeMatch.exec(raw.trim())
  if(!m||m[1].toLowerCase()==='end')throw syntax(i)
  const [ ,id,rq,r,dq,d,oq,o]=m
  const text=rq??r??dq??d??oq??o
  if(text!==undefined&&!label(text))throw syntax(i)
  if(text!==undefined||!nodes.has(id))nodes.set(id,{id,label:text??id,shape:dq||d?'decision':oq||o?'terminal':'step'})
  if(nodes.size>maxNodes)throw new Error('流程图最多 '+maxNodes+' 个节点。')
  return id
 }
 for(let i=1;i<lines.length;i++){
  const line=lines[i].trim().replace(/;$/,'')
  if(!line||/^%%(?!\{)/.test(line))continue
  const edge=edgeMatch.exec(line)
  if(!edge){node(line,i+1);continue}
  const text=(edge[2]??'').trim()
  if(!label(text))throw syntax(i+1)
  edges.push({from:node(edge[1],i+1),to:node(edge[3],i+1),label:text})
  if(edges.length>maxEdges)throw new Error('流程图最多 '+maxEdges+' 条连线。')
 }
 if(!nodes.size)throw new Error('请至少添加一个节点。')
 return {direction,nodes:[...nodes.values()],edges}
}
export function serializeFlowchart(graph){
 const {direction,nodes,edges}=graph
 if(!['TB','LR','RL','BT'].includes(direction)||!Array.isArray(nodes)||!Array.isArray(edges)||!nodes.length||nodes.length>maxNodes||edges.length>maxEdges)throw new Error('检查方向和节点数量。')
 const names=new Set()
 const body=nodes.map(({id,label:text,shape})=>{
  if(!ident.test(id)||names.has(id)||id.toLowerCase()==='end'||!text||!label(text)||!['step','decision','terminal'].includes(shape))throw new Error('请输入有效的节点名称（最多 48 字，不含括号或引号）。')
  names.add(id)
  const pair=shape==='decision'?'{}':shape==='terminal'?'()':'[]'
  return '  '+id+pair[0]+'"'+text+'"'+pair[1]
 })
 for(const {from,to,label:text} of edges){
  if(!names.has(from)||!names.has(to)||!label(text)||/-->/.test(text))throw new Error('检查连线起点、终点或标签。')
  body.push('  '+from+' -->'+(text?'|'+text+'|':'')+' '+to)
 }
 const result='flowchart '+direction+'\n'+body.join('\n')
 parseFlowchart(result)
 return result
}
const template=(id,name,description,source)=>({id,name,description,graph:parseFlowchart(source)})
export const flowTemplates=[
 template('linear','顺序流程','一步接一步','flowchart TB\nA("开始") --> B["执行操作"]\nB --> C("完成")'),
 template('decision','判断分支','按条件分成两条路径','flowchart TB\nA("提交") --> B{"通过审核"}\nB -->|是| C["发布"]\nB -->|否| D["修改"]\nD --> B'),
 template('parallel','并行汇合','分头处理后汇总','flowchart LR\nA("开始") --> B["整理数据"]\nA --> C["准备材料"]\nB --> D["汇总"]\nC --> D')
]
const units=s=>Array.from(s).reduce((n,c)=>n+(/[\x00-\x7f]/.test(c)?1:2),0)
export function layoutFlowchart({direction,nodes,edges}){
 const horizontal=direction==='LR'||direction==='RL',rev=direction==='RL'||direction==='BT'
 const rank=new Map(nodes.map(n=>[n.id,0])),processed=new Set(),inDegree=new Map(nodes.map(n=>[n.id,0]))
 edges.forEach(e=>inDegree.set(e.to,inDegree.get(e.to)+1))
 while(processed.size<nodes.length){
  const n=nodes.find(n=>!processed.has(n.id)&&!inDegree.get(n.id))??nodes.find(n=>!processed.has(n.id))
  processed.add(n.id)
  for(const e of edges)if(e.from===n.id&&!processed.has(e.to)){
   inDegree.set(e.to,inDegree.get(e.to)-1)
   rank.set(e.to,Math.max(rank.get(e.to),rank.get(n.id)+1))
  }
 }
 const groups=[]
 for(const n of nodes)(groups[rank.get(n.id)]??=[]).push(n)
 const widthOf=Math.max(142,Math.min(280,Math.max(...nodes.map(n=>units(n.label)*7+50))))
 const pad=28,along=(horizontal?widthOf:58)+76,cross=(horizontal?58:widthOf)+36
 const maxGroup=Math.max(...groups.filter(Boolean).map(g=>g.length))
 const aw=pad*2+(groups.length-1)*along+(horizontal?widthOf:58)
 const cw=pad*2+(maxGroup-1)*cross+(horizontal?58:widthOf)
 const layoutNodes=[]
 groups.forEach((g,i)=>g.forEach((n,j)=>{
  const a=pad+(rev?groups.length-1-i:i)*along,b=pad+(j+(maxGroup-g.length)/2)*cross
  layoutNodes.push({...n,x:horizontal?a:b,y:horizontal?b:a,w:widthOf,h:58})
 }))
 const map=new Map(layoutNodes.map(n=>[n.id,n]))
 const layoutEdges=edges.map(e=>{
  const a=map.get(e.from),b=map.get(e.to),cx=p=>p.x+p.w/2,cy=p=>p.y+p.h/2
  let pts
  if(a===b)pts=[[a.x+a.w,cy(a)],[a.x+a.w+17,cy(a)],[a.x+a.w+17,a.y-13],[cx(a),a.y-13],[cx(a),a.y]]
  else if(rank.get(e.to)<=rank.get(e.from)){
   if(horizontal){
    const lane=cw-11
    pts=[[cx(a),a.y+a.h],[cx(a),lane],[cx(b),lane],[cx(b),b.y+b.h]]
   }else{
    const lane=cw-11
    pts=[[a.x+a.w,cy(a)],[lane,cy(a)],[lane,cy(b)],[b.x+b.w,cy(b)]]
   }
  }else if(horizontal){
   const d=b.x>=a.x?1:-1,x1=cx(a)+d*a.w/2,x2=cx(b)-d*b.w/2,m=(x1+x2)/2
   pts=[[x1,cy(a)],[m,cy(a)],[m,cy(b)],[x2,cy(b)]]
  }else{
   const d=b.y>=a.y?1:-1,y1=cy(a)+d*a.h/2,y2=cy(b)-d*b.h/2,m=(y1+y2)/2
   pts=[[cx(a),y1],[cx(a),m],[cx(b),m],[cx(b),y2]]
  }
  return {...e,pts}
 })
 return {width:horizontal?aw:cw,height:horizontal?cw:aw,nodes:layoutNodes,edges:layoutEdges}
}
