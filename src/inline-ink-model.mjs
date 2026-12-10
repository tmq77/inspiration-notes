export const inkKinds=Object.freeze({highlight:'荧光笔',underline:'手绘下划线',circle:'圈出'})
export const inkColors=Object.freeze({amber:'柔金',rose:'珊瑚粉',violet:'鸢尾紫',blue:'海蓝',green:'松绿'})
const opening=/^<mark data-note-ink="(highlight|underline|circle)" data-note-ink-color="(amber|rose|violet|blue|green)">/
const end='</mark>'
const underlineOpen='<u>',underlineClose='</u>'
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
export function underlineMarkdown(text){
  return safeText(text)?underlineOpen+encode(text)+underlineClose:null
}
export function readUnderline(source){
  if(!source.startsWith(underlineOpen)||!source.endsWith(underlineClose)||source.length>maxText*6+7)return null
  const raw=source.slice(underlineOpen.length,-underlineClose.length),text=decode(raw)
  return safeText(text)&&encode(text)===raw?text:null
}
export function markdownInlineInk(md){
  md.inline.ruler.before('html_inline','inspiration_ink',(state,silent)=>{
    const {pos,src,posMax}=state
    if(!state.linkLevel&&src.startsWith(underlineOpen,pos)){
      const close=src.indexOf(underlineClose,pos)
      if(close<0||close-pos>maxText*6+3||close+underlineClose.length>posMax)return false
      const text=readUnderline(src.slice(pos,close+underlineClose.length))
      if(!text)return false
      if(!silent){
        state.push('note_underline_open','u',1)
        state.push('text','',0).content=text
        state.push('note_underline_close','u',-1)
      }
      state.pos=close+underlineClose.length
      return true
    }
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
      const straight=a.type==='html'&&a.value===underlineOpen&&b?.type==='html'&&b.value===underlineClose&&
        text?.type==='text'&&underlineMarkdown(text.value)!==null&&
        (source===null||Number.isInteger(start)&&Number.isInteger(stop)&&readUnderline(source.slice(start,stop))===text.value)
      if(straight){
        next.push({type:'noteUnderline',children:[text]});i+=2
      }else if(m&&m[0]===a.value&&safeText(text.value)&&canonical){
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

const sourceFormats=Object.freeze({
  bold:['**','**','strong'],italic:['*','*','em'],strike:['~~','~~','s'],underline:[underlineOpen,underlineClose,'u']
})

// A formatter must change only one style in the preview: if a selection
// touches a delimiter, link destination, or literal code it stays untouched.
export function sourceFormatChange(md,text,from,to,kind){
  const format=Object.hasOwn(sourceFormats,kind)?sourceFormats[kind]:null
  if(!format||typeof text!=='string'||text.length>240000||from<0||to<=from||to>text.length||to-from>500)return null
  const [prefix,suffix,tag]=format
  const selected=text.slice(from,to)
  if(!safeText(selected))return null
  let before
  const tags=new RegExp('</?'+tag+'>','gu')
  function prose(value){
    let count=0
    return [md.render(value).replace(tags,token=>{if(token[1]!=='/')count++;return ''}),count]
  }
  function check(start,end,insert,delta){
    if(start<0||end>text.length||!insert)return null
    before??=prose(text)
    const after=prose(text.slice(0,start)+insert+text.slice(end))
    return before[0]===after[0]&&after[1]===before[1]+delta?{from:start,to:end,insert}:null
  }
  function unwrap(raw,left,right){
    if(kind==='underline'){
      const value=readUnderline(raw)
      return value===null?null:encode(value)
    }
    return raw.startsWith(left)&&raw.endsWith(right)&&raw.length>left.length+right.length?raw.slice(left.length,-right.length):null
  }
  const pairs=[[prefix,suffix]]
  if(kind==='bold')pairs.push(['__','__'])
  if(kind==='italic')pairs.push(['_','_'])
  for(const [left,right] of pairs){
    for(const [start,end] of [[from-left.length,to+right.length],[from,to]]){
      if(start<0||end>text.length)continue
      const edit=check(start,end,unwrap(text.slice(start,end),left,right),-1)
      if(edit)return edit
    }
  }
  // Don't borrow the neighboring style runs to form a larger span.
  if((kind==='bold'||kind==='italic'||kind==='strike')&&
    (text[from-1]===prefix[0]||text[to]===suffix[0]))return null
  return check(from,to,kind==='underline'?underlineMarkdown(selected):prefix+selected+suffix,1)
}
