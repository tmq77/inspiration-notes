export const chartKinds={bar:'柱状图',line:'折线图',pie:'饼图'}
export const chartSize={width:960,height:510}
const maxRows=20,pieRows=12,maxColumns=50
const colors=['#247167','#b95b3f','#5b63a8','#b48522','#407aa7','#a84a7b','#587f34','#5a6b81','#d17a2e','#50458f','#28798d','#78614b']
const clean=x=>typeof x==='string'?x.slice(0,600).toWellFormed().trim().replace(/[\u0000-\u001f\u007f\ufffe\uffff]/g,' '):''
const escapeXml=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))
const trim=(s,n)=>{const a=[...s];return a.length>n?a.slice(0,n-1).join('')+'…':s}
const fmt=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:5})
const percent=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2})
const numeral=(n,suffix='')=>(n!==0&&Math.abs(n)<.00001?n.toExponential(2):fmt.format(n))+suffix
const shareLabel=x=>x>0&&x<.0001?'<0.01%':percent.format(x*100)+'%'
function parseValue(raw){
  const text=clean(raw).replace(/−/g,'-').replace(/％$/,'%')
  if(!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(text))return null
  const number=Number(text.replaceAll(',','').replace(/%$/,''))
  if(!Number.isFinite(number)||Math.abs(number)>1e12||(number===0&&!/^[+-]?(?:0|,|\.)+(?:[eE][+-]?\d+)?%?$/.test(text)))return null
  if(number!==0&&Math.abs(number)<1e-12)return null
  return {value:number,unit:text.endsWith('%')?'%':''}
}
const elText=(text,x,y,attrs='')=>`<text x="${x}" y="${y}" ${attrs}>${escapeXml(text)}</text>`
const coordinate=n=>Number(n.toFixed(4))
function svgDocument(title,sub,body){
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${chartSize.width}" height="${chartSize.height}" viewBox="0 0 ${chartSize.width} ${chartSize.height}"><title>${escapeXml(title)}</title><rect width="960" height="510" fill="#fff"/><path d="M38 105H922" stroke="#dfe9e5"/><g fill="#183a34" font-family="system-ui, 'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', sans-serif">${elText(trim(title,32),38,56,'font-size="30" font-weight="700"')}${elText(trim(sub,54),39,84,'font-size="15" fill="#506762"')}${body}</g></svg>`
}

function axes(points,domain,kind,unit){
  const {min,max}=domain,L=126,R=911,T=135,B=386,w=R-L,h=B-T,step=w/points.length
  const x=i=>coordinate(L+step*(i+.5))
  const y=n=>coordinate(T+(max-n)/(max-min)*h)
  const result=[]
  for(let i=0;i<=4;i++){
    const n=i===0?min:i===4?max:min+(max-min)*i/4,z=y(n)
    result.push(`<path d="M${L} ${z}H${R}" stroke="#e5ece9"/>`,elText(numeral(n,unit),L-12,z+5,'text-anchor="end" font-size="13" fill="#415851"'))
  }
  if(min<=0&&max>=0)result.push(`<path class="chart-zero" d="M${L} ${y(0)}H${R}" stroke="#91a7a0"/>`)
  let segment=[]
  function finish(){
    if(segment.length>1)result.push(`<polyline class="chart-line" points="${segment.join(' ')}" fill="none" stroke="#247167" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`)
    segment=[]
  }
  points.forEach((p,i)=>{
    if(!p){finish();return}
    const z=y(p.value),cx=x(i),title=`<title>${escapeXml(p.label+': '+numeral(p.value,unit))}</title>`
    result.push(elText(trim(p.label,12),0,0,`transform="translate(${cx} ${B+18}) rotate(-45)" text-anchor="end" font-size="12" fill="#415851"`))
    if(kind==='bar'){
      const width=Math.min(60,step*.63)
      if(p.value===0)result.push(`<path d="M${coordinate(cx-width/2)} ${z}h${coordinate(width)}" stroke="#247167" stroke-width="2">${title}</path>`)
      else result.push(`<rect class="chart-bar" x="${coordinate(cx-width/2)}" y="${Math.min(z,y(0))}" width="${coordinate(width)}" height="${coordinate(Math.abs(z-y(0)))}" rx="2" fill="${p.value<0?'#b95b3f':'#247167'}">${title}</rect>`)
    }else{
      segment.push(cx+','+z)
      result.push(`<circle cx="${cx}" cy="${z}" r="4.5" fill="#247167" stroke="white" stroke-width="1">${title}</circle>`)
    }
    if(points.length<=10)result.push(elText(numeral(p.value,unit),cx,z+(kind==='bar'&&p.value<0?17:-10),'text-anchor="middle" font-size="12" fill="#415851"'))
  })
  finish()
  return result.join('')
}

function slices(points,unit){
  const cx=284,cy=311,r=150
  let angle=-Math.PI/2
  const shape=[],legend=[]
  const active=points.filter(p=>p?.value>0)
  points.filter(Boolean).forEach((p,i)=>{
    const color=p.value===0?'#b8c2be':colors[i%colors.length],legendY=151+i*25,share=shareLabel(p.share)
    legend.push(`<g><title>${escapeXml(p.label+': '+numeral(p.value,unit)+' · '+share)}</title><circle cx="534" cy="${legendY-4}" r="6" fill="${color}"/>${elText(trim(p.label,14),551,legendY,'font-size="15"')}${elText(numeral(p.value,unit),793,legendY,'font-size="13" fill="#506762" text-anchor="end"')}${elText(share,885,legendY,'font-size="15" text-anchor="end" font-weight="700"')}</g>`)
    if(!p.value)return
    const title=`<title>${escapeXml(p.label+': '+share)}</title>`
    if(active.length===1||p.share>=1){
      shape.push(`<circle class="chart-slice" cx="${cx}" cy="${cy}" r="${r}" fill="${color}">${title}</circle>`)
      return
    }
    const start=[coordinate(cx+Math.cos(angle)*r),coordinate(cy+Math.sin(angle)*r)]
    angle+=p.share*Math.PI*2
    const end=[coordinate(cx+Math.cos(angle)*r),coordinate(cy+Math.sin(angle)*r)]
    shape.push(`<path class="chart-slice" d="M${cx} ${cy}L${start.join(' ')}A${r} ${r} 0 ${p.share>.5?1:0} 1 ${end.join(' ')}Z" fill="${color}">${title}</path>`)
  })
  return shape.join('')+legend.join('')
}

export function tableChart({headers,rows,kind,category,value}={}){
  const fail=(code,message,invalid=[])=>({ok:false,code,message,invalid})
  if(!Object.hasOwn(chartKinds,kind))return fail('kind','请选择图表类型。')
  if(!Array.isArray(headers)||!Array.isArray(rows)||!Number.isInteger(category)||!Number.isInteger(value)||category===value||Math.min(category,value)<0||Math.max(category,value)>=headers.length)return fail('columns','请分别选择两个不同的列。')
  if(headers.length>maxColumns)return fail('limit','表格列数超过 50 列，暂不能出图。')
  const cap=kind==='pie'?pieRows:maxRows
  if(rows.length>cap)return fail('limit','这种图表最多支持 '+cap+' 行，请先缩小表格。')
  const invalid=[],units=new Set()
  const points=rows.map((row,i)=>{
    const label=clean(row?.[category]),n=parseValue(row?.[value])
    if(!label||!n){invalid.push(i+1);return null}
    units.add(n.unit)
    return {label,value:n.value}
  })
  const real=points.filter(Boolean)
  if(!real.length)return fail('empty','没有可用的数据，请检查分类和数值列。',invalid)
  if(units.size>1)return fail('units','同一数值列请统一使用普通数字或百分数。',invalid)
  const unit=[...units][0],label=clean(headers[value])||'数值',categoryName=clean(headers[category])||'分类'
  const title=label+' · '+chartKinds[kind],sub=categoryName+' / '+label+' · '+real.length+' 行'+(invalid.length?'有效数据':'数据')
  let domain=null,body=''
  if(kind==='pie'){
    if(real.some(p=>p.value<0))return fail('pie-negative','饼图不能包含负数。可以改用柱状图或折线图。',invalid)
    const total=real.reduce((n,p)=>n+p.value,0)
    if(!total)return fail('pie-zero','饼图至少需要一个大于零的数值。',invalid)
    real.forEach(p=>{p.share=p.value/total})
    body=slices(points,unit)
  }else{
    let min=Math.min(...real.map(p=>p.value)),max=Math.max(...real.map(p=>p.value))
    if(kind==='bar'){min=Math.min(0,min);max=Math.max(0,max)}
    if(min===max){
      const margin=Math.abs(min)*.1||1
      if(kind==='bar')max=1;else{min-=margin;max+=margin}
    }
    domain={min,max}
    body=axes(points,domain,kind,unit)
  }
  return {ok:true,title,points,invalid,domain,svg:svgDocument(title,sub,body)}
}
