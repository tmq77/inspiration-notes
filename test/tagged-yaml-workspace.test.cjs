const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')

test('body-only edits preserve the exact saved tag YAML including mixed line endings and BOM',async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-tagged-yaml-'))
  try{
    const folder=path.join(tmp,'notes');await fs.mkdir(folder)
    const file=path.join(folder,'列表.md'),header='\uFEFF---\r\n# keep\ntags: ["123"]  # retain\r\n...\n'
    await fs.writeFile(file,header+'# 表格\n')
    const ws=new Workspace(path.join(tmp,'projects.json')),p=await ws.add(folder)
    const old=await ws.read(p.id,'列表.md')
    await ws.save(p.id,'列表.md',old.version,old.text.replace('表格','更新'),[])
    assert.equal(await fs.readFile(file,'utf8'),header+'# 更新\n')
  }finally{await fs.rm(tmp,{recursive:true,force:true})}
})
