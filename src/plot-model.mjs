const fns=new Map(Object.entries({sin:Math.sin,cos:Math.cos,tan:Math.tan,sqrt:Math.sqrt,
  abs:Math.abs,ln:Math.log,log:Math.log10,log10:Math.log10,exp:Math.exp}))
const power={'+':[1,2],'-':[1,2],'*':[2,3],'/':[2,3],'^':[4,4]}
const number=/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i
const err=message=>new Error(message)
const invalid=()=>err('表达式无效。只支持数字、x、pi、e、括号、+ - * / ^ 和内置数学函数。')
const maxBody=2400,maxAxis=1e6
const LABELS='# inspiration-labels: '
const finite=x=>Number.isFinite(x)
export function parseExpression(value){
  if(typeof value!=='string'||!value.trim()||value.length>200)throw invalid()
  let i=0,look
  function read(){
    while(/\s/.test(value[i]||''))i++
    if(i===value.length)return ''
    const rest=value.slice(i),num=number.exec(rest),word=/^[a-z][a-z0-9]*/i.exec(rest)
    if(num){i+=num[0].length;const n=Number(num[0]);if(!finite(n))throw invalid();return n}
    if(word){i+=word[0].length;return word[0].toLowerCase()}
    const token=value[i++]
    if(!'+-*/^()'.includes(token))throw invalid()
    return token
  }
  function take(){const item=look;look=read();return item}
  look=read()
  function expr(min,depth){
    if(depth>28)throw err('表达式嵌套过深。')
    const token=take()
    let left
    if(typeof token==='number')left=['n',token]
    else if(token==='x')left=['x']
    else if(token==='pi'||token==='e')left=['n',token==='pi'?Math.PI:Math.E]
    else if(token==='-'||token==='+')left=[token==='-'?'neg':'pos',expr(3,depth+1)]
    else if(token==='('){
      left=expr(0,depth+1)
      if(take()!==')')throw invalid()
    }else if(fns.has(token)&&take()==='('){
      left=['fn',token,expr(0,depth+1)]
      if(take()!==')')throw invalid()
    }else throw invalid()
    while(Object.hasOwn(power,look)&&power[look][0]>=min){
      const op=take()
      left=[op,left,expr(power[op][1],depth+1)]
    }
    return left
  }
  const node=expr(0,0)
  if(look!=='')throw invalid()
  return node
}
export function evaluateExpression([op,a,b],x){
  if(op==='n')return a
  if(op==='x')return x
  if(op==='fn')return fns.get(a)(evaluateExpression(b,x))
  const l=evaluateExpression(a,x)
  if(op==='neg')return -l
  if(op==='pos')return l
  const r=evaluateExpression(b,x)
  switch(op){
    case '+':return l+r
    case '-':return l-r
    case '*':return l*r
    case '/':return l/r
    case '^':return l**r
  }
}
const inside=(lo,hi,phase,period)=>Math.ceil((lo-phase)/period)<=Math.floor((hi-phase)/period)
const box=(...values)=>values.every(finite)?[Math.min(...values),Math.max(...values)]:null
function product(a,b,c,d){return box(a*c,a*d,b*c,b*d)}
function interval([op,a,b],lo,hi){
  if(op==='n')return [a,a]
  if(op==='x')return [lo,hi]
  if(op==='fn'){
    const range=interval(b,lo,hi)
    if(!range)return null
    const [l,h]=range,fn=fns.get(a)
    if(a==='sqrt'&&l<0||['ln','log','log10'].includes(a)&&l<=0)return null
    if(a==='tan'&&inside(l,h,Math.PI/2,Math.PI))return null
    if(a==='sin'||a==='cos'){
      const phase=a==='sin'?Math.PI/2:0
      return box(fn(l),fn(h),...(inside(l,h,phase,2*Math.PI)?[1]:[]),
        ...(inside(l,h,phase+Math.PI,2*Math.PI)?[-1]:[]))
    }
    return a==='abs'&&l<=0&&h>=0?box(0,fn(l),fn(h)):box(fn(l),fn(h))
  }
  const left=interval(a,lo,hi)
  if(!left)return null
  const [l,h]=left
  if(op==='neg')return [-h,-l]
  if(op==='pos')return left
  const right=interval(b,lo,hi)
  if(!right)return null
  const [u,v]=right
  if(op==='+')return box(l+u,h+v)
  if(op==='-')return box(l-v,h-u)
  if(op==='*')return product(l,h,u,v)
  if(op==='/')return u<=0&&v>=0?null:product(l,h,1/v,1/u)
  if(op==='^'){
    if(u===v){
      if(u===0)return [1,1]
      if(l<0&&!Number.isInteger(u)||l<=0&&h>=0&&u<0)return null
      return l<0&&h>0&&u>0?box(l**u,h**u,0):box(l**u,h**u)
    }
    if(l<=0)return null
    const p=product(Math.log(l),Math.log(h),u,v)
    return p?box(Math.exp(p[0]),Math.exp(p[1])):null
  }
  return null
}
export function parsePlot(source){
  if(typeof source!=='string'||source.length>maxBody)throw err('函数图配置过长。')
  const xDefault=[-10,10],yDefault=[-10,10],axes={},curves=[]
  let captions
  for(const [index,line] of source.split(/\r?\n/).entries()){
    const raw=line.trim()
    if(!raw||raw.startsWith('# inspiration-wizard: '))continue
    try{
      if(raw.startsWith(LABELS)){
        let next
        try{next=JSON.parse(raw.slice(LABELS.length))}catch{}
        if(captions||!Array.isArray(next)||next.length>3||next.some(n=>typeof n!=='string'||n.length>36||/[\x00-\x1f]/.test(n)))throw err('曲线名称无效。')
        captions=next
        continue
      }
      const axis=/^([xy])\s*:\s*\[([^,]+),([^\]]+)\]\s*$/i.exec(raw)
      if(axis){
        const id=axis[1].toLowerCase()
        const values=axis.slice(2).map(v=>v.trim())
        if(axes[id]||values.some(v=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)))throw err('坐标轴范围应写成 x: [-10, 10]，且不能重复。')
        const [from,to]=values.map(Number)
        if(!finite(from)||!finite(to)||Math.abs(from)>maxAxis||Math.abs(to)>maxAxis||to-from<1e-6)throw err('坐标轴下限必须小于上限，且范围有效。')
        axes[id]=[from,to];continue
      }
      const m=/^y\s*=\s*(.+)$/i.exec(raw)
      if(!m)throw err('用 y = 表达式 定义一条曲线。')
      if(curves.length>=3)throw err('每张图最多 3 条曲线。')
      curves.push({label:m[1],ast:parseExpression(m[1])})
    }catch(e){throw err('第 '+(index+1)+' 行：'+e.message)}
  }
  if(!curves.length)throw err('请至少输入一条 y = 表达式。')
  curves.forEach((curve,i)=>{if(captions?.[i]?.trim())curve.caption=captions[i].trim()})
  return {x:axes.x??xDefault,y:axes.y??yDefault,curves}
}
export function sampleCurve(ast,[from,to],{steps=160}={}){
  steps=Math.max(16,Math.min(320,Math.trunc(steps)||160))
  const curves=[];let current=[],budget=steps*18
  function finish(){if(current.length>=2)curves.push(current);current=[]}
  function edge(ax,ay,bx,by,depth){
    if(--budget<0){finish();return}
    if(finite(ay)&&finite(by)&&interval(ast,ax,bx)){
      if(!current.length||current.at(-1)[0]!==ax){finish();current.push([ax,ay])}
      current.push([bx,by]);return
    }
    if(depth>=4||ax===bx){finish();return}
    const mid=(ax+bx)/2,my=evaluateExpression(ast,mid)
    if(!finite(ay)&&!finite(by)&&!finite(my)){finish();return}
    edge(ax,ay,mid,my,depth+1);edge(mid,my,bx,by,depth+1)
  }
  let ax=from,ay=evaluateExpression(ast,ax)
  for(let i=1;i<=steps;i++){
    const bx=i===steps?to:from+(to-from)*i/steps,by=evaluateExpression(ast,bx)
    edge(ax,ay,bx,by,0);ax=bx;ay=by
  }
  finish()
  return curves
}


export function stripPlotLabels(source){
  return source.split(/\r?\n/).filter(line=>!line.trimStart().startsWith(LABELS)).join('\n').trim()
}
export function withPlotLabels(source,labels){
  const base=stripPlotLabels(source)
  const names=labels.slice(0,3).map(value=>value.trim())
  return names.some(Boolean)?base+'\n'+LABELS+JSON.stringify(names):base
}
