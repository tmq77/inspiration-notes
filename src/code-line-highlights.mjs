import MarkdownIt from 'markdown-it'

export const MAX_CODE_LINES=3000
export const MAX_HIGHLIGHT_SOURCE=240000
const key='inspiration-lines='
const noCode=/^(?:plot|mermaid|latex)$/i
const scan=new MarkdownIt({html:true})

export function normalizeHighlightLines(lines,maxLine=MAX_CODE_LINES){
  const limit=Math.min(maxLine,MAX_CODE_LINES)
  if(!Array.isArray(lines))return []
  return [...new Set(lines.filter(n=>Number.isInteger(n)&&n>=1&&n<=limit))].sort((a,b)=>a-b)
}
export function parseHighlightLines(input,maxLine=MAX_CODE_LINES){
  if(typeof input!=='string'||input.length>15000)return null
  const text=input.trim()
  if(!text)return []
  const limit=Math.min(maxLine,MAX_CODE_LINES),lines=new Set()
  for(const value of text.split(',')){
    const m=/^([1-9]\d{0,3})(?:\s*-\s*([1-9]\d{0,3}))?$/.exec(value.trim())
    if(!m)return null
    const first=Number(m[1]),last=Number(m[2]??first)
    if(first>last||last>limit)return null
    for(let i=first;i<=last;i++)lines.add(i)
  }
  return [...lines].sort((a,b)=>a-b)
}
export function formatHighlightLines(lines){
  const ranges=[]
  const numbers=normalizeHighlightLines(lines)
  for(let i=0;i<numbers.length;i++){
    const first=numbers[i]
    let last=first
    while(numbers[i+1]===last+1)last=numbers[++i]
    ranges.push(first===last?String(first):first+'-'+last)
  }
  return ranges.join(',')
}
export function decodeFenceInfo(info){
  const fields=String(info??'').trim().split(/\s+/).filter(Boolean)
  const raw=fields.filter(token=>token.startsWith(key))
  const language=fields[0]?.startsWith(key)?'':fields.shift()??''
  const lines=raw.length===1&&raw[0].length>key.length?parseHighlightLines(raw[0].slice(key.length)):raw.length===0?[]:null
  return {language,meta:fields.filter(token=>!token.startsWith(key)).join(' '),lines:lines??[],valid:lines!==null}
}
export function encodeFenceInfo({language,meta},lines){
  const value=formatHighlightLines(lines)
  return [language,meta,value?key+value:''].filter(Boolean).join(' ')
}
export function toggleHighlightLine(lines,line,maxLine){
  const next=normalizeHighlightLines(lines,maxLine)
  if(!Number.isInteger(line)||line<1||line>Math.min(maxLine,MAX_CODE_LINES))return next
  return next.includes(line)?next.filter(n=>n!==line):normalizeHighlightLines([...next,line],maxLine)
}
export function isHighlightableLanguage(language){
  return !noCode.test(language)
}
export function codeLineCount(content){
  return content?content.split('\n').length-(content.endsWith('\n')?1:0):0
}

/** A fence extension recognized only by Inspiration Notes. Markdown peers can read the code normally. */
export function installCodeLineHighlightFence(md){
  const render=md.renderer.rules.fence
  md.renderer.rules.fence=(tokens,i,...args)=>{
    const token=tokens[i],{language,meta,lines,valid}=decodeFenceInfo(token.info)
    if(!valid||!lines.length)return render(tokens,i,...args)
    const range=formatHighlightLines(normalizeHighlightLines(lines,codeLineCount(token.content)))
    const next=Object.assign(Object.create(Object.getPrototypeOf(token)),token,{
      attrs:token.attrs?.map(pair=>[...pair])??null,info:[language,language?meta:''].filter(Boolean).join(' ')
    })
    if(range&&isHighlightableLanguage(language))next.attrSet('data-note-code-highlight',range)
    // Only the current token is read by the normal fence renderer. Other custom
    // fences already take the existing render path when no marker is present.
    const copy=tokens.slice();copy[i]=next
    return render(copy,i,...args)
  }
  return md
}

export function inspectCodeFences(text){
  if(typeof text!=='string'||text.length>MAX_HIGHLIGHT_SOURCE||!text.includes('```')&&!text.includes('~~~'))return []
  const rows=text.split('\n'),out=[]
  const offsets=[0]
  for(let i=0;i<rows.length;i++)offsets.push(offsets[i]+rows[i].length+1)
  // Only block tokens are needed; don't parse inline Markdown on each edit.
  const tokens=[]
  scan.block.parse(text.replace(/\r\n?|\u0000/g,value=>value==='\u0000'?'\ufffd':'\n'),scan,{},tokens)
  for(const token of tokens){
    if(token.type!=='fence'||!token.map)continue
    const [start,end]=token.map,row=rows[start]
    const at=row.indexOf(token.markup)
    const {language,lines,valid}=decodeFenceInfo(token.info)
    const count=codeLineCount(token.content)
    if(at<0||row.slice(at+token.markup.length).trim()!==token.info.trim()||
      !valid||!isHighlightableLanguage(language)||!count||count>MAX_CODE_LINES)continue
    out.push({startLine:start+1,endLine:end,lastLine:Math.min(start+1+count,end),lineCount:count,
      from:offsets[start]+at+token.markup.length,to:offsets[start]+row.length,
      info:row.slice(at+token.markup.length),lines:normalizeHighlightLines(lines,count)})
  }
  return out
}
export function sourceHighlightEdit(text,fence,lines){
  if(!fence||text.slice(fence.from,fence.to)!==fence.info)return null
  const parsed=decodeFenceInfo(fence.info)
  if(!parsed.valid||!isHighlightableLanguage(parsed.language))return null
  const value=formatHighlightLines(normalizeHighlightLines(lines,fence.lineCount))
  const existing=/(^|[ \t]+)inspiration-lines=[^\s]+(?=[ \t]|$)/
  let insert
  if(existing.test(fence.info))insert=fence.info.replace(existing,(match,space)=>value?space+key+value:'')
  else if(value){
    const body=fence.info.trimEnd(),tail=fence.info.slice(body.length)
    insert=body+(body?' ':'')+key+value+tail
  }else return null
  return insert===fence.info?null:{from:fence.from,to:fence.to,insert}
}
