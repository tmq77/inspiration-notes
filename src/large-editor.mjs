export const LARGE_NOTE_BYTES=5*1024*1024
const utf8=new TextEncoder()
export function shouldUseLightEditor(text){
  if(text.length<=Math.floor(LARGE_NOTE_BYTES/3))return false
  return text.length>LARGE_NOTE_BYTES||utf8.encode(text).byteLength>LARGE_NOTE_BYTES
}
export function shouldDeferPreview(text){
  if(text.length>=240000)return true
  let lines=1,start=0,dollars=0
  for(let i=0;i<text.length;i++){
    if(i-start>=12000)return true
    if(text.charCodeAt(i)===36&&++dollars>800)return true
    if(text.charCodeAt(i)===10){if(++lines>6000)return true;start=i+1}
  }
  // Byte-heavy CJK notes can cross the budget with fewer UTF-16 code units.
  return text.length>=80000&&utf8.encode(text).byteLength>=260*1024
}
export function previewExcerpt(doc,line,column=0){
  const from=Math.max(1,line-59),to=Math.min(doc.lines,line+120),max=36000
  const center=doc.line(line).text
  // Cap both giant single lines and the amount of neighboring text expanded.
  const start=center.length>max?Math.max(0,Math.min(center.length-max,column-Math.floor(max/2))):0
  const middle=center.slice(start,start+max)
  let used=middle.length,first=line,last=line
  const before=[],after=[]
  for(let n=line-1;n>=from;n--){
    const value=doc.line(n).text
    if(used+value.length+1>max)break
    before.push(value);used+=value.length+1;first=n
  }
  for(let n=line+1;n<=to;n++){
    const value=doc.line(n).text
    if(used+value.length+1>max)break
    after.push(value);used+=value.length+1;last=n
  }
  return {text:[...before.reverse(),middle,...after].join('\n'),from:first,to:last,clipped:first>1||last<doc.lines||center.length>max}
}
export function createPreviewQueue({paint,delay=110}){
  let timer,rev=0
  const cancel=()=>{++rev;clearTimeout(timer)}
  return {cancel,schedule(value,wait=delay){
    cancel();const token=rev
    timer=setTimeout(()=>{if(token===rev)paint(value)},wait)
  }}
}
