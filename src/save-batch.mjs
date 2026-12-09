export async function saveBatch(tabs,write){
  const saved=[],failed=[]
  for(const tab of tabs){
    try{await write(tab);saved.push(tab)}
    catch(e){failed.push({tab,code:e?.code,message:e?.message||'无法保存。'})}
  }
  return {saved,failed}
}
