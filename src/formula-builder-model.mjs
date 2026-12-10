import MarkdownIt from 'markdown-it'
import {documentBlocks} from './document-blocks.mjs'
import {markdownMath,typesetMath} from './math-markdown.mjs'
import {sourceBlock} from './editing.mjs'

export const formulaTemplates=Object.freeze([
  {id:'fraction',label:'分数',glyph:'½',fields:[['分子','x+1'],['分母','2']]},
  {id:'root',label:'根号',glyph:'√',fields:[['被开方数','x+1'],['根指数（可留空）','默认为 2']]},
  {id:'power',label:'上标',glyph:'x²',fields:[['底数','x'],['指数','2']]},
  {id:'subscript',label:'下标',glyph:'aₙ',fields:[['基符号','a'],['下标','n']]},
  {id:'matrix',label:'矩阵',glyph:'▦',fields:[]}
])
export const formulaSlotLimit=200
const modes=new Set(['inline','block'])
const parser=new MarkdownIt({html:false}).use(markdownMath).use(documentBlocks)
const maxTeX=4000

function slot(raw,optional=false){
  if(typeof raw!=='string'||raw.length>formulaSlotLimit||/[\u0000-\u001f\u007f$]/.test(raw))
    throw Error('单个输入框请填写不含美元符号或换行的短表达式。')
  const part=raw.trim()
  if(!part&&!optional)throw Error('请填完公式中的空格。')
  let depth=0
  for(let i=0;i<part.length;i++){
    const c=part[i]
    if(c==='\\'){
      if(i===part.length-1||part[i+1]==='\\'||part[i+1]==='$')throw Error('请检查公式中的转义。')
      i++;continue
    }
    if(c==='{')depth++
    if(c==='}'&&--depth<0)throw Error('请检查花括号有没有配齐。')
    if(c==='&')throw Error('矩阵请在每个格子分别输入，不用写分隔符。')
  }
  if(depth!==0)throw Error('请检查花括号有没有配齐。')
  return part
}

export function buildFormula(template,fields,mode,{rows=2,cols=2}={}){
  if(!modes.has(mode)||!Array.isArray(fields))throw Error('请先选择公式结构和插入位置。')
  const matrix=template==='matrix'
  if(matrix&&![rows,cols].every(n=>Number.isInteger(n)&&n>=2&&n<=4))throw Error('矩阵可使用 2 至 4 行及列。')
  if(fields.length!==(matrix?rows*cols:2))throw Error('请填完公式中的空格。')
  const parts=fields.map((value,i)=>slot(value,template==='root'&&i===1))
  const [a,b]=parts
  let latex
  switch(template){
    case 'fraction':latex='\\frac{'+a+'}{'+b+'}';break
    case 'root':
      if(/[\[\]]/.test(b))throw Error('根指数中请勿使用方括号。')
      latex='\\sqrt'+(b?'['+b+']':'')+'{'+a+'}';break
    case 'power':latex='{'+a+'}^{'+b+'}';break
    case 'subscript':latex='{'+a+'}_{'+b+'}';break
    case 'matrix':
      latex='\\begin{bmatrix}'+Array.from({length:rows},(_,i)=>parts.slice(i*cols,(i+1)*cols).join(' & ')).join(' \\\\ ')+'\\end{bmatrix}'
      break
    default:throw Error('请选择公式结构。')
  }
  const html=typesetMath(latex,mode==='block')
  if(!html)throw Error('无法渲染这个公式，请检查表达式。')
  return {latex,mode,html}
}
function matchingMath(tokens,kind,latex){
  let count=0
  function visit(token){
    if(token.type===kind&&token.content===latex)count++
    token.children?.forEach(visit)
  }
  tokens.forEach(visit)
  return count
}
function blockEnd(text,at,tokens){
  const offsets=[0]
  let line=0
  for(let pos=text.indexOf('\n');pos!==-1;pos=text.indexOf('\n',pos+1)){
    offsets.push(pos+1)
    if(pos<at)line++
  }
  const outer=tokens.find(t=>t.block&&t.level===0&&t.nesting>=0&&t.map?.[0]<=line&&line<t.map[1])
  if(!outer)return text.slice(offsets[line],offsets[line+1]).trim()?null:at
  if(['fence','code_block','note_math_block','note_frontmatter','note_stable_anchor','note_unused_footnote'].includes(outer.type))return null
  let last=outer.map[1]-1
  while(last>line&&!text.slice(offsets[last],offsets[last+1]).trim())last--
  return offsets[last+1]===undefined?text.length:offsets[last+1]-1
}
export function formulaSourceEdit(text,{from,to},{latex,mode},md=parser){
  if(typeof text!=='string'||![from,to].every(Number.isInteger)||from<0||to<from||to>text.length||
    !modes.has(mode)||typeof latex!=='string'||!latex||latex.length>maxTeX||/[\n\r$]/.test(latex))return null
  const before=md.parse(text,{})
  let edit
  if(mode==='block'){
    const at=blockEnd(text,to,before)
    if(at===null)return null
    edit=sourceBlock(text,at,'$$\n'+latex+'\n$$')
    edit.anchor=edit.head=edit.from+edit.insert.trimEnd().length
  }else{
    if(text.slice(from,to).includes('\n'))return null
    const insert='$'+latex+'$'
    edit={from,to,insert,anchor:from+insert.length}
  }
  const replacement=text.slice(0,edit.from)+edit.insert+text.slice(edit.to)
  const kind='note_math_'+mode
  // Use the actual Markdown parser to fail closed in fences, reference
  // destinations or other contexts where these delimiters would be literal.
  if(matchingMath(md.parse(replacement,{}),kind,latex)!==matchingMath(before,kind,latex)+1)return null
  return edit
}
