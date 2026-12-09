const marker='# inspiration-wizard: '
const maxValue=1e6
const num=(key,label,fallback,extra={})=>({key,label,fallback,type:'number',...extra})
const opt=(key,label,fallback,options)=>({key,label,fallback,options,type:'select'})
const upDown=[['up','向上'],['down','向下']]
const pivot=(x='中心横坐标',y='中心纵坐标')=>[num('h',x,0),num('k',y,0)]
const limits=(x,y,padX=4,padY=4)=>({x,y,padX,padY})
const yes=(check,message)=>{if(!check)throw new Error(message)}
const sum=(t,n)=>'('+t+')+('+n+')'
const shift=(axis,n)=>'('+axis+'-('+n+'))'
const scale=(n,t)=>'('+n+')*('+t+')'
const readNumber=(raw,label)=>{
  let value=typeof raw==='number'?raw:typeof raw==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())?Number(raw):NaN
  if(!Number.isFinite(value)||Math.abs(value)>maxValue)throw new Error(label+'请输入绝对值不超过 1,000,000 的数字。')
  return value===0?0:value
}
const points=[
  ['line','两点画直线','填两个点，不用算斜率','M5 24L34 5M10 20l.1.1M28 9l.1.1',
    [num('x1','第一个点 · 横坐标',-2),num('y1','第一个点 · 纵坐标',-1),num('x2','第二个点 · 横坐标',2),num('y2','第二个点 · 纵坐标',3)],
    p=>{
      yes(p.x1!==p.x2,'两个点的横坐标不能相同；竖直直线不是 y = f(x)。')
      const dx=shift('x',p.x1)
      return {lines:[sum('((' + p.y2 + ')-(' + p.y1 + '))/((' + p.x2 + ')-(' + p.x1 + '))*'+dx,p.y1)],range:limits([p.x1,p.x2],[p.y1,p.y2])}
    }],
  ['horizontal','水平参考线','标出目标或基准高度','M5 15h29',
    [num('height','参考线高度',3)],
    p=>({lines:[String(p.height)],range:limits([0],[p.height],8,5)})],
  ['parabola','抛物线','用顶点和开口找形状','M6 5Q20 46 34 5',
    [...pivot('顶点横坐标','顶点纵坐标'),opt('direction','开口朝向','up',upDown),num('width','开口陡峭程度',1,{min:.01,range:[.1,4,.1],help:'数值越大，开口越窄。'})],
    p=>{
      yes(p.width>0,'开口陡峭程度须大于 0。')
      const turn=p.direction==='down'?-p.width:p.width
      return {lines:[sum(scale(turn,shift('x',p.h)+'^2'),p.k)],range:limits([p.h],[p.k,p.k+turn*5],4,2)}
    }],
  ['sine','周期波形','看重复变化和波峰','M4 15C8 3 13 3 19 15S30 27 35 15',
    [num('amplitude','振幅 · 距中线高度',3,{min:0}),num('period','周期 · 多久重复一次',6,{min:.01}),num('start','起点横坐标',0),num('center','中线高度',0)],
    p=>{
      yes(p.amplitude>0,'振幅须大于 0。');yes(p.period>0,'周期须大于 0。')
      return {lines:[sum(scale(p.amplitude,'sin(2*pi*'+shift('x',p.start)+'/('+p.period+'))'),p.center)],range:limits([p.start-p.period,p.start+p.period],[p.center-p.amplitude,p.center+p.amplitude],.25,1)}
    }],
  ['exponential','指数增长／衰减','填初始值和增长比例','M5 25C21 25 29 22 34 6',
    [num('start','初始值 · x = 0',10),num('rate','每期增长百分比',25,{min:-99.99,help:'负数表示衰减，例如 -20 表示每期少 20%。'})],
    p=>{
      yes(p.rate>-100,'每期增长百分比须大于 -100。')
      const edge=p.rate>=0?p.start*(1+p.rate/100)**4:p.start
      return {lines:[scale(p.start,'(1+('+p.rate+')/100)^x')],range:limits([0,4],[0,p.start,edge],1,2)}
    }],
  ['reciprocal','反比例曲线','调整曲线和两条渐近线','M4 17C12 17 15 21 16 27M23 4C23 12 27 15 35 15',
    [num('strength','比例系数',6,{help:'负数会交换两支曲线的朝向。'}),...pivot('竖直渐近线位置','水平渐近线高度')],
    p=>{
      yes(p.strength!==0,'比例系数不能为 0。')
      return {lines:[sum('('+p.strength+')/'+shift('x',p.h),p.k)],range:limits([p.h],[p.k],Math.max(5,Math.sqrt(Math.abs(p.strength))*2),Math.max(4,Math.sqrt(Math.abs(p.strength))*2))}
    }],
  ['absolute','绝对值 V 形','用尖点和斜率画折线','M5 5L20 25 35 5',
    [...pivot('尖点横坐标','尖点纵坐标'),num('steep','两侧斜率系数',1,{help:'填负数可画出倒 V。'})],
    p=>({lines:[sum(scale(p.steep,'abs('+shift('x',p.h)+')'),p.k)],range:limits([p.h],[p.k,p.k+3*p.steep],5,2)})],
  ['sqrt','平方根曲线','从某一点开始，逐渐放缓','M6 25Q10 9 34 6',
    [...pivot('起点横坐标','起点纵坐标'),num('strength','上升系数',2)],
    p=>({lines:[sum(scale(p.strength,'sqrt('+shift('x',p.h)+')'),p.k)],range:limits([p.h,p.h+7],[p.k,p.k+2.65*p.strength],1,1)})],
  ['log','对数曲线','配置起点边界和底数','M10 27C12 16 18 9 35 6',
    [...pivot('定义域边界 · x','纵向位移'),num('base','底数',10,{min:.01})],
    p=>{
      yes(p.base>0&&p.base!==1,'对数底数须大于 0 且不等于 1。')
      return {lines:[sum('ln('+shift('x',p.h)+')/ln('+p.base+')',p.k)],range:limits([p.h,p.h+8],[p.k,p.k+Math.log(2)/Math.log(p.base),p.k+Math.log(.25)/Math.log(p.base)],1,2)}
    }],
  ['cubic','三次曲线','以拐点为中心的 S 形','M5 27C9 18 14 15 20 15S29 13 35 4',
    [...pivot('拐点横坐标','拐点纵坐标'),opt('direction','朝向','up',[['up','向右上升'],['down','向右下降']]),num('steep','陡峭程度',.5,{min:.01})],
    p=>{
      yes(p.steep>0,'陡峭程度须大于 0。')
      return {lines:[sum(scale(p.direction==='down'?-p.steep:p.steep,shift('x',p.h)+'^3'),p.k)],range:limits([p.h],[p.k-p.steep*8,p.k+p.steep*8],4,2)}
    }],
  ['bell','钟形曲线','设置峰值和宽窄','M4 26C15 26 12 4 20 4S25 26 36 26',
    [num('center','中心横坐标',0),num('peak','峰值高度',7,{min:.01}),num('width','曲线宽度',2,{min:.01})],
    p=>{
      yes(p.peak>0&&p.width>0,'峰值与曲线宽度须大于 0。')
      return {lines:[scale(p.peak,'exp(-('+shift('x',p.center)+'/('+p.width+'))^2/2)')],range:limits([p.center-3*p.width,p.center+3*p.width],[0,p.peak],.15,1)}
    }],
  ['comparison','两组趋势对比','把两个方案放在同一张图','M4 25L35 5M4 8L35 23',
    [num('a0','方案 A · 起点',2),num('aStep','方案 A · 每期增量',1.8),num('b0','方案 B · 起点',6),num('bStep','方案 B · 每期增量',.6)],
    p=>({lines:[sum(scale(p.aStep,'x'),p.a0),sum(scale(p.bStep,'x'),p.b0)],range:limits([0,7],[p.a0,p.b0,p.a0+7*p.aStep,p.b0+7*p.bStep],1,2)})],
]
function safeRange(values,padding){
  const actual=values.filter(Number.isFinite).map(v=>Math.max(-maxValue,Math.min(maxValue,v)))
  if(!actual.length)return [-10,10]
  const low=Math.min(...actual),high=Math.max(...actual),space=Math.max(padding,Math.min((high-low)*.11,2e5),1e-4)
  return [Math.max(-maxValue,low-space),Math.min(maxValue,high+space)].map(n=>Number(n.toPrecision(9)))
}
const byId=new Map(points.map(([id,title,subtitle,icon,fields,generate],i)=>[id,{id,title,subtitle,icon,fields,generate,group:i<6?'common':'more'}]))
export const plotTemplates=Object.freeze([...byId.values()].map(({generate,...data})=>Object.freeze(data)))
export const getPlotTemplate=id=>plotTemplates.find(item=>item.id===id)??null
export function defaultWizard(id='line'){
  const template=getPlotTemplate(id)
  if(!template)throw new Error('这个模板不存在。')
  return {id,params:Object.fromEntries(template.fields.map(f=>[f.key,f.fallback])),axes:{x:null,y:null}}
}
export function prepareWizard(state){
  const t=byId.get(state?.id)
  if(!t)throw new Error('请选择一个模板。')
  const params={}
  for(const field of t.fields){
    const raw=state.params?.[field.key]
    if(field.type==='select'){
      yes(field.options.some(([value])=>raw===value),'请选择'+field.label+'。')
      params[field.key]=raw
    }else params[field.key]=readNumber(raw,field.label+'：')
  }
  const {lines,range}=t.generate(params)
  const suggested={x:safeRange(range.x,range.padX),y:safeRange(range.y,range.padY)}
  const axes={}
  for(const key of ['x','y']){
    const active=state.axes?.[key]
    if(active==null){axes[key]=null;continue}
    const heading=key==='x'?'横轴':'纵轴'
    yes(Array.isArray(active)&&active.length===2,heading+'范围需要两个数字。')
    const [left,right]=active.map(n=>readNumber(n,heading+'：'))
    yes(right-left>=1e-6,heading+'范围必须从小到大，且差值不小于 0.000001。')
    axes[key]=[left,right]
  }
  return {state:{id:t.id,params,axes},suggested,lines,anchors:{x:range.x,y:range.y}}
}
export function buildWizardPlot(state){
  const {state:clean,suggested,lines}=prepareWizard(state)
  const meta={v:1,t:clean.id,p:Object.values(clean.params),r:[clean.axes.x,clean.axes.y]}
  const x=clean.axes.x??suggested.x,y=clean.axes.y??suggested.y
  return [marker+JSON.stringify(meta),'x: ['+x.join(', ')+']','y: ['+y.join(', ')+']',...lines.map(line=>'y = '+line)].join('\n')
}
export function readWizardPlot(source){
  if(typeof source!=='string'||source.length>2400)return null
  const text=source.replaceAll('\r\n','\n').trim()
  const first=text.split('\n',1)[0]
  if(!first.startsWith(marker)||first.length>512)return null
  try{
    const meta=JSON.parse(first.slice(marker.length)),template=getPlotTemplate(meta?.t)
    if(meta?.v!==1||!template||!Array.isArray(meta.p)||meta.p.length!==template.fields.length||!Array.isArray(meta.r)||meta.r.length!==2)return null
    const params=Object.fromEntries(template.fields.map((field,i)=>[field.key,meta.p[i]]))
    const state={id:meta.t,params,axes:{x:meta.r[0],y:meta.r[1]}}
    // Only restore the form if expressions/axes remain exactly those the form generated.
    return buildWizardPlot(state)===text?state:null
  }catch{return null}
}
export function getWizardAnchors(source){
  const wizard=readWizardPlot(source)
  if(!wizard)return null
  const {anchors,suggested}=prepareWizard(wizard)
  return {...anchors,suggested}
}
