import {load, CORE_SCHEMA} from 'js-yaml'

const MAX_HEAD = 16_384
const MAX_TAGS = 40
const MAX_TAG_CHARS = 48
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key)
const unsupported = '无法安全修改这份笔记的 YAML 标签，请在源码中检查或修改。'
const invalidTags = '标签不能包含控制字符，每个最多 48 个字符，每篇最多 40 个标签。'
const parse = text => load(text, {schema:CORE_SCHEMA,maxDepth:32, listener(event,state) {
  // CORE_SCHEMA rejects custom tags; the listener sees resolved builtin types too.
  if(event==='close' && state.anchor!==null) fail()
}})
const fail = (message=unsupported) => { throw new Error(message) }
const linePattern = /[^\r\n]*(?:\r\n|\n|\r|$)/g
const closing = /^(?:---|\.\.\.)[ \t]*$/
const rootKey = /^([\p{L}\p{N}_][\p{L}\p{N}_. -]*):(?=$|[ \t])/u
const logical = line => line.replace(/(?:\r\n|\r|\n)$/,'')
const ending = line => line.slice(logical(line).length)

export function normalizeNoteTag(value) {
  return typeof value === 'string' ? value.trim().normalize('NFKC').toLowerCase() : ''
}

function cleanTags(values) {
  if(!Array.isArray(values)||values.length>MAX_TAGS) fail(invalidTags)
  const unique = new Map()
  for(const value of values) {
    const key=normalizeNoteTag(value)
    if(!key || Array.from(value.trim()).length>MAX_TAG_CHARS || /[\u0000-\u001f\u007f-\u009f\ud800-\udfff\u2028\u2029\u0085]/u.test(value)) fail(invalidTags)
    if(!unique.has(key)) unique.set(key,value.trim())
  }
  return [...unique.values()]
}

function readHeader(text) {
  const bom=text.startsWith('\uFEFF')?'\uFEFF':''
  const prefix=text.slice(bom.length,bom.length+MAX_HEAD+1)
  const lines = prefix.match(linePattern)
  if(!/^---[ \t]*$/.test(logical(lines[0]??''))) return null
  let offset=lines[0].length
  const close=lines.findIndex((line,index)=>index>0 && closing.test(logical(line)))
  if(close<1) fail()
  for(let i=1;i<=close;i++) offset+=lines[i].length
  if(offset>MAX_HEAD || new TextEncoder().encode(prefix.slice(0,offset)).length>MAX_HEAD) fail()
  return {lines:lines.slice(0,close+1),newline:ending(lines[0]),bom,offset:offset+bom.length}
}

// YAML comments start after whitespace outside a quoted scalar. A hash inside a
// quoted string remains part of the tag, and doubled single quotes get skipped.
function splitComment(text) {
  let quote='', token=false
  for(let i=0;i<text.length;i++) {
    const char=text[i]
    if(quote) {
      if(quote==='"' && char==='\\') i++
      else if(char===quote) {
        if(quote==="'" && text[i+1]==="'") i++
        else quote=''
      }
    } else if(char==='#' && (i===0 || /\s/.test(text[i-1]))) {
      return [text.slice(0,i).trimEnd(),text.slice(i)]
    } else if((char==='"'||char==="'")&&!token) {
      quote=char; token=true
    } else if(char===','||char==='[') token=false
    else if(!/\s/.test(char)) token=true
  }
  return [text.trimEnd(),'']
}

function inspect(text) {
  const header=readHeader(text)
  if(!header) return {tags:[],header:null}
  const lines=header.lines.slice(1,-1)
  // Validate the whole YAML document before editing. CORE_SCHEMA does not
  // evaluate custom constructors and rejects multiple documents/duplicate keys.
  const meta=parse(lines.join(''))
  if(meta!==undefined && !(meta===null && lines.every(line=>/^\s*(?:#.*)?$/.test(logical(line))))
      && (!meta||Array.isArray(meta)||typeof meta!=='object')) fail()
  if(meta && ['__proto__','constructor','prototype','<<'].some(key=>own(meta,key))) fail()
  const keyPattern=/^(?:tags|"tags"|'tags')[ \t]*:(?=$|[ \t])/
  const index=lines.findIndex(line=>keyPattern.test(logical(line)))
  if(!meta || !own(meta,'tags')) return {tags:[],header}
  if(index<0) fail()
  // Safety boundary: edit only literal one-line flow lists or a simple block
  // sequence. Complex tags can still be changed manually in the source editor.
  const key=keyPattern.exec(logical(lines[index]))[0]
  const [field,comment]=splitComment(logical(lines[index]).slice(key.length))
  let serialized, remove=[]
  if(field) {
    if(!/^\s*\[[\s\S]*\]$/.test(field)) fail()
    serialized=parse(field.trim())
    if(!Array.isArray(serialized)||serialized.some(x=>typeof x!=='string')) fail()
  } else {
    serialized=[]
    for(let i=index+1;i<lines.length;i++) {
      const text=logical(lines[i])
      if(/^\s*(?:#.*)?$/.test(text)) continue
      const match=/^( *)-[ \t]+(.*)$/.exec(text)
      if(!match) {
        if(rootKey.test(text) || /^\S/.test(text)) break
        fail()
      }
      const [value,lineComment]=splitComment(match[2])
      if(!value || /^[!&*|>\[\]{\}?]/.test(value)) fail()
      const single=parse(value)
      if(typeof single!=='string') fail()
      serialized.push(single)
      remove.push({index:i+1,replacement:lineComment?match[1]+lineComment+ending(lines[i]):''})
    }
  }
  if(!Array.isArray(meta.tags)||serialized.length!==meta.tags.length||serialized.some((tag,i)=>tag!==meta.tags[i])) fail()
  return {tags:cleanTags(serialized),header,index:index+1,remove,comment,key}
}

export function readNoteTags(text) {
  try { return {tags:inspect(text).tags,error:null} }
  catch(e) { return {tags:[],error:e.message===invalidTags?invalidTags:unsupported} }
}

export function writeNoteTags(text, values) {
  let result
  try { result=inspect(text) }
  catch(e) { fail(e.message===invalidTags?invalidTags:unsupported) }
  const tags=cleanTags(values)
  if(tags.length===result.tags.length&&tags.every((tag,i)=>tag===result.tags[i])) return text
  const replacement=(result.key??'tags:')+' ['+tags.map(tag=>JSON.stringify(tag)).join(', ')+']'
  const {header,index,remove,comment}=result
  if(!header) {
    const bom=text.startsWith('\uFEFF')?'\uFEFF':''
    const newline=text.match(/\r\n|\n|\r/)?.[0]||'\n'
    return bom+'---'+newline+replacement+newline+'---'+newline+text.slice(bom.length)
  }
  const lines=header.lines.slice()
  if(index===undefined) lines.splice(lines.length-1,0,replacement+header.newline)
  else {
    const spacing = comment ? ' '+comment : ''
    lines[index]=replacement+spacing+ending(lines[index])
    for(const {index,replacement} of remove) lines[index]=replacement
  }
  const next=header.bom+lines.join('')+text.slice(header.offset)
  const checked=readNoteTags(next)
  if(checked.error || checked.tags.length!==tags.length || checked.tags.some((tag,i)=>tag!==tags[i])) fail()
  return next
}

export function filterTaggedNotes(notes, selected) {
  const filters=selected.map(normalizeNoteTag)
  return notes.filter(({tags}) => {
    const keys = new Set(tags.map(normalizeNoteTag))
    return filters.every(key=>keys.has(key))
  })
}
