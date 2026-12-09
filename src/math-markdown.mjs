import katex from 'katex'

export const mathOptions=Object.freeze({trust:false,maxExpand:300,maxSize:18,strict:'ignore'})
export function typesetMath(value,displayMode=false,output='htmlAndMathml'){
  if(!value||value.length>4000)return null
  try{
    return katex.renderToString(value,{...mathOptions,displayMode,output,throwOnError:true,trust:()=>{throw new Error('Trusted TeX commands are disabled')}})
  }catch{return null}
}
function validClose(src,pos,end){
  if(pos<=0||/\s/.test(src[pos-1])||/\d/.test(src[pos+1]??'')||src[pos+1]==='$'||pos>=end)return false
  let escapes=0
  for(let i=pos-1;src[i]==='\\';i--)escapes++
  return escapes%2===0
}
export function markdownMath(md){
  md.inline.ruler.after('escape','note_math_inline',(state,silent)=>{
    const {src,pos,posMax}=state
    if(src[pos]!=='$'||src[pos-1]==='$'||!src[pos+1]||/[\s$]/.test(src[pos+1]))return false
    let end=src.indexOf('$',pos+1)
    if(end===-1||!validClose(src,end,posMax)||src.slice(pos,end).includes('\n'))return false
    if(!silent)state.push('note_math_inline','span',0).content=src.slice(pos+1,end)
    state.pos=end+1
    return true
  })
  md.block.ruler.after('fence','note_math_block',(state,line,end,silent)=>{
    if(state.sCount[line]-state.blkIndent>=4)return false
    const at=n=>state.src.slice(state.bMarks[n]+state.tShift[n],state.eMarks[n])
    if(at(line).trimEnd()!=='$$')return false
    let close=line+1
    while(close<end&&state.sCount[close]>=state.blkIndent&&at(close).trimEnd()!=='$$')close++
    if(close>=end||at(close).trimEnd()!=='$$'||close===line+1||state.sCount[close]<state.blkIndent)return false
    if(silent)return true
    const t=state.push('note_math_block','div',0)
    t.block=true;t.map=[line,close+1]
    t.content=state.getLines(line+1,close,state.blkIndent,false).trim()
    state.line=close+1;return true
  },{alt:['paragraph','reference','blockquote','list']})
  for(const kind of ['inline','block']){
    md.renderer.rules['note_math_'+kind]=(tokens,i)=>{
      const value=md.utils.escapeHtml(tokens[i].content),tag=kind==='block'?'div':'span'
      return '<'+tag+' class="note-math note-math-'+kind+'" data-note-math="'+kind+'">'+value+'</'+tag+'>'+(kind==='block'?'\n':'')
    }
  }
}
