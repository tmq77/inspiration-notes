// Only closed comments are recognized. No Markdown path enables raw HTML.
export function isMarkdownComment(value){
  if(typeof value!=='string')return false
  const text=value.trim()
  return text.startsWith('<!--')&&text.indexOf('-->',4)===text.length-3&&text.length>=7
}

const absent=new WeakMap()
function commentBlock(state,start,end,silent){
  const at=state.bMarks[start]+state.tShift[start]
  if(state.sCount[start]-state.blkIndent>=4||!state.src.startsWith('<!--',at)||at>=(absent.get(state)??Infinity))return false
  const close=state.src.indexOf('-->',at+4)
  if(close<0){absent.set(state,at);return false}
  const until=close+3
  let finish=start
  while(finish<end&&state.eMarks[finish]<until){
    if(finish>start&&!state.isEmpty(finish)&&state.sCount[finish]<state.blkIndent)return false
    finish++
  }
  if(finish===end||(finish>start&&state.sCount[finish]<state.blkIndent)||
     !/^[\t ]*$/.test(state.src.slice(until,state.eMarks[finish])))return false
  if(silent)return true
  state.line=finish+1
  const token=state.push('note_comment_block','',0)
  token.map=[start,state.line]
  return true
}

function commentInline(state,silent){
  const at=state.pos
  if(!state.src.startsWith('<!--',at)||at>=(absent.get(state)??Infinity))return false
  const close=state.src.indexOf('-->',at+4)
  if(close<0){absent.set(state,at);return false}
  if(close+3>state.posMax)return false
  if(!silent)state.push('note_comment_inline','',0)
  state.pos=close+3
  return true
}

export function markdownComments(md){
  md.block.ruler.before('html_block','inspiration_comment_block',commentBlock,{alt:['paragraph']})
  md.inline.ruler.before('html_inline','inspiration_comment_inline',commentInline)
  md.renderer.rules.note_comment_block=md.renderer.rules.note_comment_inline=()=> ''
}
