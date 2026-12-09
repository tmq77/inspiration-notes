const byteBudget=1024*1024
const allowed='p|h[1-6]|strong|b|em|i|blockquote|ul|ol|li|pre|code|table|thead|tbody|tr|th|td|mark|sub|sup|s'
const formats=new RegExp('<(?:\\/?(?:'+allowed+')|a href="([^"<>]*)"|\\/a|br|hr)>','y')
const invalid=()=>Object.assign(new Error('不能复制该选区的富文本内容。'),{code:'INVALID'})
function validateUrl(s){
  if(!/^https?:\/\//i.test(s)||s.length>4096||/[\u0000-\u0020\u007f\\<>"']/u.test(s))return false
  try{
    const url=new URL(s)
    return ['https:','http:'].includes(url.protocol)&&!!url.hostname&&!url.username&&!url.password
  }catch{return false}
}
function writeRichClipboard(clipboard,payload){
  const {text,html}=payload??{}
  if(typeof text!=='string'||typeof html!=='string'||!text.trim()||!html.trim())throw invalid()
  if(Buffer.byteLength(text)+Buffer.byteLength(html)>byteBudget)
    throw Object.assign(new Error('选区过大，请分段复制。'),{code:'LIMIT'})
  // Only the inert fragment produced by the formatter may reach the native
  // clipboard. CSS, images, embeds, event handlers and unknown protocols are
  // rejected here even if supplied by a different renderer caller.
  for(let i=html.indexOf('<');i!==-1;i=html.indexOf('<',formats.lastIndex)){
    formats.lastIndex=i
    const match=formats.exec(html)
    if(!match||(match[1]!==undefined&&!validateUrl(match[1])))throw invalid()
  }
  clipboard.write({text,html})
  return true
}
module.exports={writeRichClipboard}
