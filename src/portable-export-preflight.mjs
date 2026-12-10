export async function preparePortableExport(ids,projects,{appearance,bookmarks}={}){
  if(!Array.isArray(ids))throw new Error('请选择要导出的项目。')
  const index=new Map(projects.map(project=>[project.id,project]))
  const selected=[...new Set(ids)].map(id=>index.get(id))
  if(selected.some(project=>!project))throw new Error('选中的项目已不存在，请重新打开导出。')
  for(const project of selected){
    try{
      await appearance?.(project)
      await bookmarks?.(project.id)
    }catch(error){
      throw new Error('无法准备「'+project.name+'」的迁移数据：'+(error?.message||'请检查项目文件权限。'),{cause:error})
    }
  }
}
