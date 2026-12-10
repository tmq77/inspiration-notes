const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'})
export const titleKey=Symbol('title')
export function collectionCell(value){
 if(value==null)return ''
 if(typeof value==='boolean')return value?'是':'否'
 if(Array.isArray(value))return value.join('、')
 return String(value)
}
export function arrangeRows(rows,{sortKey=titleKey,descending=false,filterKey=titleKey,query=''}={}){
 const read=(row,key)=>key===titleKey?row.title:row.fields[key]
 const term=query.trim().toLocaleLowerCase()
 return rows.filter(row=>!term||collectionCell(read(row,filterKey)).toLocaleLowerCase().includes(term)).sort((a,b)=>{
  const x=read(a,sortKey),y=read(b,sortKey)
  if(x==null||y==null)return Number(x==null)-Number(y==null)||collator.compare(a.title,b.title)
  const cmp=typeof x==='number'&&typeof y==='number'?x-y:
   typeof x==='boolean'&&typeof y==='boolean'?Number(x)-Number(y):
   collator.compare(collectionCell(x),collectionCell(y))
  return (descending?-cmp:cmp)||collator.compare(a.title,b.title)
 })
}
