import katex from 'katex'
import {mathRules} from './math-rules.mjs'

export const mathOptions=Object.freeze({trust:false,maxExpand:300,maxSize:18,strict:'ignore'})
export function typesetMath(value,displayMode=false,output='htmlAndMathml'){
  if(!value||value.length>4000)return null
  try{
    return katex.renderToString(value,{...mathOptions,displayMode,output,throwOnError:true,trust:()=>{throw new Error('Trusted TeX commands are disabled')}})
  }catch{return null}
}
export function markdownMath(md){
  mathRules(md)
  for(const kind of ['inline','block']){
    md.renderer.rules['note_math_'+kind]=(tokens,i)=>{
      const value=md.utils.escapeHtml(tokens[i].content),tag=kind==='block'?'div':'span'
      return '<'+tag+' class="note-math note-math-'+kind+'" data-note-math="'+kind+'">'+value+'</'+tag+'>'+(kind==='block'?'\n':'')
    }
  }
}
