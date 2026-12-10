export const inkKinds=Object.freeze({highlight:'荧光笔',underline:'手绘下划线',circle:'圈出'})
export const inkColors=Object.freeze({amber:'柔金',rose:'珊瑚粉',violet:'鸢尾紫',blue:'海蓝',green:'松绿'})
const opening=/^<mark data-note-ink="(highlight|underline|circle)" data-note-ink-color="(amber|rose|violet|blue|green)">/
const end='</mark>'
const unsafe=/[\\&!()[\]{}<>#|:+*_$~=^\x60/'".-]/gu
const maxText=500
const encode=value=>value.replace(unsafe,char=>'&#'+char.codePointAt(0)+';')
const decode=value=>value.replace(/&#(\d{1,3});/gu,(_,code)=>String.fromCodePoint(Number(code)))
const safeText=value=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=maxText&&!/[\r\n\t\x00-\x1f\x7f]|[\ud800-\udfff]/u.test(value)
export const validInk=attrs=>Boolean(attrs&&Object.hasOwn(inkKinds,attrs.kind)&&Object.hasOwn(inkColors,attrs.color))
export const inkAttributes=attrs=>validInk(attrs)?{'data-note-ink':attrs.kind,'data-note-ink-color':attrs.color}:{}
export function inkMarkdown(text,attrs){
  return safeText(text)&&validInk(attrs)?'<mark data-note-ink="'+attrs.kind+'" data-note-ink-color="'+attrs.color+'">'+encode(text)+end:null
}
export function readInk(source){
  const match=opening.exec(source)
  if(!match||!source.endsWith(end))return null
  const prefix=match[0].length,raw=source.slice(prefix,-end.length),text=decode(raw)
  if(raw.length>maxText*6||!safeText(text)||encode(text)!==raw)return null
  return {kind:match[1],color:match[2],text,prefix,rawLength:raw.length}
}
export function markdownInlineInk(md){
  md.inline.ruler.before('html_inline','inspiration_ink',(state,silent)=>{
    const {pos,src,posMax}=state
    if(!src.startsWith('<mark data-note-ink=',pos))return false
    const close=src.indexOf(end,pos)
    if(close<0||close-pos>maxText*6+100||close+end.length>posMax)return false
    const mark=readInk(src.slice(pos,close+end.length))
    if(!mark)return false
    if(!silent){
      const start=state.push('note_ink_open','mark',1)
      start.attrs=Object.entries(inkAttributes(mark))
      state.push('text','',0).content=mark.text
      state.push('note_ink_close','mark',-1)
    }
    state.pos=close+end.length
    return true
  })
}
export function remarkInkTree(tree,file){
  const source=typeof file?.value==='string'?file.value:null
  function walk(node){
    if(!node.children||['link','linkReference','image','imageReference'].includes(node.type))return
    const next=[]
    for(let i=0;i<node.children.length;i++){
      const a=node.children[i],text=node.children[i+1],b=node.children[i+2]
      const m=a.type==='html'&&text?.type==='text'&&b?.type==='html'&&b.value===end&&opening.exec(a.value)
      const start=a.position?.start?.offset,stop=b?.position?.end?.offset
      const canonical=source===null||Number.isInteger(start)&&Number.isInteger(stop)&&readInk(source.slice(start,stop))?.text===text?.value
      if(m&&m[0]===a.value&&safeText(text.value)&&canonical){
        // Source-spelled tags are inert unless their exact canonical text
        // sequence matches. A literal HTML sibling cannot expand permissions.
        next.push({type:'noteInk',kind:m[1],color:m[2],children:[text]});i+=2
      }else{
        walk(a);next.push(a)
      }
    }
    node.children=next
  }
  walk(tree)
}
function renderedProse(md,text){
  let marks=0
  const html=md.render(text).replace(/<mark data-note-ink="(?:highlight|underline|circle)" data-note-ink-color="(?:amber|rose|violet|blue|green)">([\s\S]*?)<\/mark>/gu,(_,body)=>{marks++;return body})
  return {html,marks}
}
export function sourceInkChange(md,text,from,to,attrs){
  if(typeof text!=='string'||text.length>240000||from<0||to<=from||to>text.length)return null
  const selected=text.slice(from,to)
  if(!safeText(selected))return null
  const rowStart=text.lastIndexOf('\n',from-1)+1,rowEnd=text.indexOf('\n',to)
  const line=text.slice(rowStart,rowEnd<0?text.length:rowEnd)
  for(const match of line.matchAll(/<mark data-note-ink="[^"]+" data-note-ink-color="[^"]+">[^<]+<\/mark>/gu)){
    const current=readInk(match[0])
    if(!current)continue
    const start=rowStart+match.index,stop=start+match[0].length,inner=start+current.prefix
    if(from>=inner&&to<=inner+current.rawLength){
      const insert=attrs?inkMarkdown(current.text,attrs):encode(current.text)
      if(!insert)return null
      return verified(start,stop,insert,attrs?0:-1)
    }
    if(from<stop&&to>start)return null
  }
  if(!attrs||[...selected].some(c=>encode(c)!==c)||/[\\*_`~]/u.test(text[from-1]??'')||/[*_`~]/u.test(text[to]??''))return null
  const insert=inkMarkdown(selected,attrs)
  return insert&&verified(from,to,insert,1)
  function verified(start,stop,insert,delta){
    const before=renderedProse(md,text),after=renderedProse(md,text.slice(0,start)+insert+text.slice(stop))
    return before.html===after.html&&after.marks===before.marks+delta?{from:start,to:stop,insert}:null
  }
}
