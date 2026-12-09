import {evaluateExpression,parsePlot,sampleCurve} from './plot-model.mjs'
import {fitPlotRange} from './plot-fit.mjs'

const ns='http://www.w3.org/2000/svg',W=640,H=320,L=56,R=616,T=23,B=275
const colors=['var(--accent)','var(--plot-teal)','var(--plot-rust)']
const cache=new Map(),shells='[data-note-plot]'
let nextId=0
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
function label(n){return Math.abs(n)<1e-10?'0':Number(n.toPrecision(5)).toString()}
function html(tag,cls='',value=''){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(value)node.textContent=value
  return node
}
function svg(tag,attrs={},value=''){
  const node=document.createElementNS(ns,tag)
  for(const [key,v] of Object.entries(attrs))node.setAttribute(key,v)
  if(value)node.textContent=value
  return node
}
function button(text,accessible=text){
  const n=html('button','btn plot-btn',text);n.type='button';n.setAttribute('aria-label',accessible);return n
}
const escape=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
export const plotPlaceholder=(source,position)=>{
  const shown=source.length>2400?source.slice(0,2401):source
  return '<div class="plot-shell" data-note-plot'+(position?' data-plot-from="'+position[0]+'" data-plot-to="'+position[1]+'"':'')+'><pre>'+escape(shown)+'</pre></div>'
}
export function installPlotFence(md){
  const prior=md.renderer.rules.fence
  md.renderer.rules.fence=(tokens,i,options,env,self)=>tokens[i].info.trim()==='plot'?plotPlaceholder(tokens[i].content,env?.plotPositions?tokens[i].map:null):prior(tokens,i,options,env,self)
}
function curveData(original,plot,x){
  const key=JSON.stringify([original,...x])
  if(cache.has(key)){
    const saved=cache.get(key);cache.delete(key);cache.set(key,saved);return saved
  }
  const data=plot.curves.map(c=>sampleCurve(c.ast,x))
  cache.set(key,data);if(cache.size>24)cache.delete(cache.keys().next().value)
  return data
}
export function mountPlot(host,source,{owner=null,copyImage,editPlot,staticPlot=false,anchors}={}){
  let plot
  const card=html('figure','plot-card'),bar=html('div','plot-toolbar'),head=html('strong','','函数图'),controls=html('div','plot-controls')
  head.setAttribute('contenteditable','false')
  bar.append(head,controls);card.append(bar)
  card.setAttribute('contenteditable','false')
  if(editPlot&&!staticPlot){
    const open=button('编辑')
    open.onclick=()=>editPlot(host,owner,source)
    controls.append(open)
  }else if(owner&&!staticPlot){
    const open=button(owner.classList.contains('plot-editing')?'收起源码':'编辑')
    open.onclick=()=>{
      const editing=owner.classList.toggle('plot-editing')
      open.textContent=editing?'收起源码':'编辑'
      open.setAttribute('aria-label',open.textContent)
      open.setAttribute('aria-expanded',String(editing))
      if(editing)owner.querySelector('.cm-content')?.focus()
    }
    open.setAttribute('aria-expanded',String(owner.classList.contains('plot-editing')))
    controls.append(open)
  }
  try{plot=parsePlot(source)}catch(e){
    const issue=html('p','plot-error',e.message)
    issue.setAttribute('role','status');card.append(issue)
    host.replaceChildren(card);return false
  }
  let rangeX=plot.x,rangeY=plot.y
  const zoomIn=button('＋','放大函数图'),zoomOut=button('−','缩小函数图'),reset=button('复位','复位函数图')
  const fit=button('适配','适配曲线')
  const copy=copyImage?button('复制 PNG','复制函数图为 PNG'):null
  if(!staticPlot){controls.append(zoomOut,zoomIn,fit,reset);if(copy)controls.append(copy)}
  const graph=svg('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'笛卡尔坐标函数曲线',class:'plot-svg'})
  const legend=html('figcaption','plot-legend'),readout=html('output','plot-readout','指向图中位置可查看函数值。')
  plot.curves.forEach(({label,caption},i)=>{
    const item=html('span','plot-key',caption||'y = '+label)
    if(caption)item.title='y = '+label
    item.style.setProperty('--curve',colors[i]);legend.append(item)
  })
  card.append(graph,legend)
  if(!staticPlot)card.append(readout)
  const cid='note-plot-clip-'+(++nextId)
  const defs=svg('defs'),clip=svg('clipPath',{id:cid});clip.append(svg('rect',{x:L,y:T,width:R-L,height:B-T}));defs.append(clip)
  const grid=svg('g'),paths=svg('g',{'clip-path':'url(#'+cid+')'}),marker=svg('line',{class:'plot-marker',y1:T,y2:B,visibility:'hidden'})
  graph.append(defs,grid,paths,marker)
  const px=v=>L+(v-rangeX[0])*(R-L)/(rangeX[1]-rangeX[0])
  const py=v=>B-(v-rangeY[0])*(B-T)/(rangeY[1]-rangeY[0])
  function draw(){
    grid.replaceChildren();paths.replaceChildren()
    marker.setAttribute('visibility','hidden');readout.textContent='指向图中位置可查看函数值。'
    for(let i=0;i<=5;i++){
      const x=L+(R-L)*i/5,y=B-(B-T)*i/5
      const ax=rangeX[0]+i*(rangeX[1]-rangeX[0])/5,ay=rangeY[0]+i*(rangeY[1]-rangeY[0])/5
      grid.append(svg('line',{x1:x,y1:T,x2:x,y2:B,class:'plot-grid'}),
        svg('line',{x1:L,y1:y,x2:R,y2:y,class:'plot-grid'}),
        svg('text',{x,y:B+22,'text-anchor':'middle'},label(ax)),
        svg('text',{x:L-8,y:y+4,'text-anchor':'end'},label(ay)))
    }
    if(rangeX[0]<=0&&rangeX[1]>=0)grid.append(svg('line',{x1:px(0),x2:px(0),y1:T,y2:B,class:'plot-axis'}))
    if(rangeY[0]<=0&&rangeY[1]>=0)grid.append(svg('line',{x1:L,x2:R,y1:py(0),y2:py(0),class:'plot-axis'}))
    const data=curveData(source,plot,rangeX)
    for(const [index,segments] of data.entries()){
      for(const segment of segments){
        const points=segment.map(([x,y])=>Math.round(px(x)*10)/10+','+Math.round(clamp(py(y),T-1e5,B+1e5)*10)/10).join(' ')
        paths.append(svg('polyline',{points,stroke:colors[index],class:'plot-curve','data-curve':index}))
      }
    }
    if(paths.childElementCount===0)readout.textContent='当前横轴范围内没有可绘制的曲线。'
    zoomIn.disabled=rangeX[1]-rangeX[0]<2e-6||rangeY[1]-rangeY[0]<2e-6
    zoomOut.disabled=Math.max(...rangeX.map(Math.abs),...rangeY.map(Math.abs))>=1e6
  }
  function zoom(factor){
    const scale=range=>{
      const half=(range[1]-range[0])*factor/2,center=(range[0]+range[1])/2
      return [clamp(center-half,-1e6,1e6),clamp(center+half,-1e6,1e6)]
    }
    rangeX=scale(rangeX);rangeY=scale(rangeY);draw()
  }
  zoomIn.onclick=()=>zoom(.7);zoomOut.onclick=()=>zoom(1/.7)
  reset.onclick=()=>{rangeX=plot.x;rangeY=plot.y;draw()}
  fit.onclick=()=>{
    const values=fitPlotRange(plot,rangeX,anchors?.(source)?.y)
    if(values){rangeY=values;draw();readout.textContent='纵轴已适配曲线；原图配置未改。'}
    else readout.textContent='当前横轴范围内没有有效的函数值。'
  }
  if(copy)copy.onclick=async()=>{
    copy.disabled=true
    try{await copyImage(await plotPng(graph,card,plot.curves));readout.textContent='已复制 PNG。'}
    catch(e){readout.textContent=e?.message||'无法复制图像。'}
    finally{copy.disabled=false}
  }
  if(staticPlot){host.replaceChildren(card);draw();return true}
  let frame=0
  graph.addEventListener('pointermove',e=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      if(!graph.isConnected)return
      const box=graph.getBoundingClientRect(),x=(e.clientX-box.left)*W/box.width,y=(e.clientY-box.top)*H/box.height
      if(x<L||x>R||y<T||y>B){marker.setAttribute('visibility','hidden');return}
      marker.setAttribute('x1',x);marker.setAttribute('x2',x);marker.setAttribute('visibility','visible')
      const at=rangeX[0]+(x-L)*(rangeX[1]-rangeX[0])/(R-L)
      const values=plot.curves.map((c,i)=>{const v=evaluateExpression(c.ast,at);return (c.caption||'曲线 '+(i+1))+'：'+(Number.isFinite(v)?label(v):'未定义')})
      readout.textContent='x = '+label(at)+' · '+values.join(' · ')
    })
  })
  graph.addEventListener('pointerleave',()=>{cancelAnimationFrame(frame);marker.setAttribute('visibility','hidden')})
  host.replaceChildren(card);draw();return true
}
async function plotPng(graph,card,curves){
  const cloned=graph.cloneNode(true),a=graph.querySelectorAll('*'),b=cloned.querySelectorAll('*')
  for(let i=0;i<a.length;i++){
    const style=getComputedStyle(a[i]),n=b[i]
    for(const k of ['stroke','stroke-width','stroke-linejoin','stroke-linecap','fill','font-size','font-family','visibility','stroke-dasharray']){
      const value=style.getPropertyValue(k)
      if(value)n.style.setProperty(k,value)
    }
  }
  cloned.setAttribute('width',W);cloned.setAttribute('height',H)
  const art=new Image()
  art.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(cloned))
  await art.decode()
  const canvas=document.createElement('canvas'),width=W+36,height=H+55+curves.length*20
  canvas.width=width*2;canvas.height=height*2
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('无法创建图片画布。')
  ctx.scale(2,2);ctx.fillStyle=getComputedStyle(card).backgroundColor;ctx.fillRect(0,0,width,height)
  ctx.fillStyle=getComputedStyle(card.querySelector('strong')).color;ctx.font='bold 16px sans-serif';ctx.fillText('函数图',18,26)
  ctx.drawImage(art,18,33,W,H)
  const keys=card.querySelectorAll('.plot-key')
  ctx.font='13px sans-serif'
  for(const [i,c] of curves.entries()){
    const color=getComputedStyle(graph.querySelector('[data-curve="'+i+'"]')||graph).stroke
    ctx.fillStyle=color!=='none'?color:getComputedStyle(card).color
    ctx.fillRect(18,362+i*20,12,3)
    ctx.fillStyle=getComputedStyle(keys[i]||card).color
    ctx.fillText(c.caption||'y = '+c.label,37,367+i*20,W-20)
  }
  return canvas.toDataURL('image/png')
}
export function watchPlots(root,{copyImage,editPlot,canEdit,anchors}={}){
  const seen=new WeakSet(),pending=new Set()
  const io=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue
      const shell=entry.target
      io.unobserve(shell);pending.delete(shell)
      if(!root.contains(shell))continue
      const owner=shell.closest('.milkdown-code-block')
      mountPlot(shell,shell.querySelector('pre')?.textContent??'',{owner,copyImage,editPlot:canEdit?.(shell,owner)?editPlot:null,anchors})
    }
  },{rootMargin:'65px'})
  function add(el){
    if(!el.matches(shells)||seen.has(el))return
    seen.add(el)
    const owner=el.closest('.milkdown-code-block')
    owner?.classList.add('notes-plot-code')
    if(pending.size>=60){
      const warning=html('p','plot-budget','此页函数图较多，打开源码可查看其余配置。')
      el.prepend(warning);return
    }
    pending.add(el);io.observe(el)
  }
  const find=el=>{if(el.nodeType===1){add(el);el.querySelectorAll(shells).forEach(add)}}
  const observer=new MutationObserver(records=>{
    for(const shell of pending)if(!root.contains(shell)){pending.delete(shell);io.unobserve(shell)}
    for(const record of records)for(const n of record.addedNodes)find(n)
    for(const record of records){
      const owner=record.target.nodeType===1&&record.target.closest('.notes-plot-code')
      if(owner&&!owner.querySelector(shells))owner.classList.remove('notes-plot-code','plot-editing')
    }
  })
  observer.observe(root,{subtree:true,childList:true})
  find(root)
  return ()=>{observer.disconnect();io.disconnect();pending.clear()}
}
