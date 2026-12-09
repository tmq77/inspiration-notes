export function clipboardWebURL(value){
 if(!/^https?:\/\//i.test(value||'')||/[\x00-\x1f\x7f]/.test(value)||value.length>4096)return null
 try{
   const u=new URL(value)
   if(!u.hostname||u.username||u.password)return null
   return u.href.replace(/[()<>[\]\\]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())
 }catch{return null}
}
export function markdownCell(value){return value.replace(/\s+/g,' ').trim().replace(/\|/g,'\\|')}
export function fenceFor(value,min){
 let n=min
 for(const run of value.matchAll(/`+/g))n=Math.max(n,run[0].length+1)
 return '`'.repeat(n)
}
export function markdownCodeSpan(value){
 const text=value.replace(/\r\n|[\r\n]/g,' ')
 const fence=fenceFor(text,1)
 const pad=/^`|`$/.test(text)||(/^ /.test(text)&&/ $/.test(text)&&text.trim()!=='')?' ':''
 return fence+pad+text+pad+fence
}
