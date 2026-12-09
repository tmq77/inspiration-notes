import {sampleCurve} from './plot-model.mjs'

export function fitPlotRange(plot,x,anchors=[]){
  const values=plot.curves.flatMap(({ast})=>sampleCurve(ast,x).flatMap(points=>points.map(p=>p[1])))
    .filter(value=>Number.isFinite(value)&&Math.abs(value)<=1e6).sort((a,b)=>a-b)
  if(!values.length)return null
  const trim=Math.floor(values.length*.06)
  const pins=anchors.filter(n=>Number.isFinite(n)&&Math.abs(n)<=1e6)
  const min=Math.min(values[trim],...pins),max=Math.max(values[values.length-1-trim],...pins)
  const space=Math.max(1e-5,Math.abs(max)*1e-6,(max-min)*.13)
  return [Math.max(-1e6,min-space),Math.min(1e6,max+space)]
}
