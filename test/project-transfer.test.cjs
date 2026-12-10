const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const {createWorkspaceZip,previewWorkspaceZip,importWorkspaceZip,portablePath,normalizeWebLink}=require('../src/project-transfer.cjs')
async function setup(t) {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-transfer-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const source=new Workspace(path.join(root,'state','from.json'))
  const destination=new Workspace(path.join(root,'state','to.json'))
  const base=name=>path.join(root,name)
  const target=base('incoming')
  await fs.mkdir(target)
  async function project(dir, name){
    const projectPath=base(path.join(dir,name))
    await fs.mkdir(path.join(projectPath,'图片','空目录'),{recursive:true})
    await fs.mkdir(path.join(projectPath,'.inspiration','templates'),{recursive:true})
    await fs.writeFile(path.join(projectPath,'首篇.md'),'# 周报\n[第二章](下篇.md#第二章)\n![白板](图片/白板.png)')
    await fs.writeFile(path.join(projectPath,'下篇.md'),'## 第二章\n')
    await fs.writeFile(path.join(projectPath,'图片','白板.png'),Buffer.from([1,3,5,7,9]))
    await fs.writeFile(path.join(projectPath,'.inspiration','templates','周报.md'),'# 模板')
    await fs.writeFile(path.join(projectPath,'.inspiration','references.bib'),'@book{a,title={Foo}}')
    return source.add(projectPath)
  }
  return {source,destination,base,target,project}
}
test('single ZIP has one project folder and restores markdown, empty folders, assets, templates and BibTeX',async t=>{
  const f=await setup(t)
  const p=await f.project('work','工作笔记')
  await fs.symlink(f.base('state'),path.join(p.root,'外部'),'junction')
  const file=f.base('一个.zip')
  const saved=await createWorkspaceZip({workspace:f.source,ids:[p.id],file})
  assert.deepEqual(saved.projects,['工作笔记'])
  assert.deepEqual(saved.skipped,['工作笔记/外部'])
  const parsed=await previewWorkspaceZip({file,parent:f.target})
  assert.deepEqual(parsed.projects,[{source:'工作笔记',destination:'工作笔记'}])
  assert.deepEqual(f.destination.projects(),[])
  const result=await importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected:parsed})
  assert.equal(result.projects.length,1)
  assert.deepEqual((await fs.readdir(f.target)),['工作笔记'])
  const root=result.projects[0].root
  assert.equal((await fs.readFile(path.join(root,'首篇.md'),'utf8')).includes('下篇.md#第二章'),true)
  assert.deepEqual(await fs.readFile(path.join(root,'图片','白板.png')),Buffer.from([1,3,5,7,9]))
  assert.deepEqual(await fs.readdir(path.join(root,'图片','空目录')),[])
  assert.equal(await fs.readFile(path.join(root,'.inspiration','references.bib'),'utf8'),'@book{a,title={Foo}}')
  assert.equal(await fs.readFile(path.join(root,'.inspiration','templates','周报.md'),'utf8'),'# 模板')
  const reloaded=new Workspace(f.destination.settings)
  await reloaded.load()
  assert.deepEqual(reloaded.projects(),result.projects)
})
test('multiple same-name projects get distinct ZIP roots and never overwrite occupied destinations',async t=>{
  const f=await setup(t)
  const p=await f.project('first','同名'), q=await f.project('second','同名')
  const file=f.base('多个.zip')
  const saved=await createWorkspaceZip({workspace:f.source,ids:[p.id,q.id],file})
  assert.deepEqual(saved.projects,['同名','同名 (2)'])
  await fs.mkdir(path.join(f.target,'同名'))
  await fs.writeFile(path.join(f.target,'同名','已有.txt'),'原内容')
  const parsed=await previewWorkspaceZip({file,parent:f.target})
  assert.deepEqual(parsed.projects,[{source:'同名',destination:'同名 (3)'},{source:'同名 (2)',destination:'同名 (2)'}])
  await fs.mkdir(path.join(f.target,'同名 (2)'))
  await assert.rejects(importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected:parsed}),{code:'CONFLICT'})
  assert.equal(await fs.readFile(path.join(f.target,'同名','已有.txt'),'utf8'),'原内容')
  assert.deepEqual(f.destination.projects(),[])
})
test('an import registry failure rolls back previously staged projects',async t=>{
  const f=await setup(t)
  const p=await f.project('first','甲'), q=await f.project('second','乙')
  const file=f.base('回滚.zip')
  await createWorkspaceZip({workspace:f.source,ids:[p.id,q.id],file})
  const parsed=await previewWorkspaceZip({file,parent:f.target})
  await fs.mkdir(f.destination.settings)
  await assert.rejects(importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected:parsed}))
  assert.deepEqual(await fs.readdir(f.target),[])
  assert.deepEqual(f.destination.projects(),[])
})
test('rejects unportable ZIP path components instead of silently rewriting them',()=>{
  assert.deepEqual(portablePath('项目/.inspiration/references.bib'),['项目','.inspiration','references.bib'])
  for(const value of ['/absolute','a/../b','a/CON.txt','a/file.','a/file ','a/C:','a\\b','a//b','a#x/..']){
    assert.throws(()=>portablePath(value),{code:'INVALID'})
  }
})
test('external web links reject protocols, credentials and control characters',()=>{
  assert.equal(normalizeWebLink('https://example.org/a'), 'https://example.org/a')
  for(const url of ['file:///private','javascript:alert(1)','//example.com','https://test:abc@example.org','https://example.org/\n']){
    assert.throws(()=>normalizeWebLink(url),{code:'INVALID'})
  }
})

async function writeFixture(file, rows){
  const {ZipFile}=require('yazl')
  const {pipeline}=require('node:stream/promises')
  const zip=new ZipFile()
  zip.on('error',err=>zip.outputStream.destroy(err))
  for(const [name,text,options] of rows)zip.addBuffer(Buffer.from(text),name,{compress:false,...options})
  const writing=pipeline(zip.outputStream,require('node:fs').createWriteStream(file,{flags:'wx'}))
  zip.end()
  await writing
}
test('ZIP preview rejects root files, path spelling collisions and linked items',async t=>{
  const f=await setup(t)
  const options={parent:f.target}
  const layouts=[
    [['README.md','a']],
    [['工作/笔记.md','a'],['工作/笔记.md','b']],
    [['工作/Notes.md','a'],['工作/notes.md','b']],
    [['工作/É.md','a'],['工作/E\u0301.md','b']],
    [['工作/link','not a regular file',{mode:0o120777}]],
  ]
  for(const [n,rows] of layouts.entries()){
    const file=f.base('invalid-'+n+'.zip')
    await writeFixture(file,rows)
    await assert.rejects(previewWorkspaceZip({file,...options}),{code:'INVALID'})
  }
  assert.deepEqual(await fs.readdir(f.target),[])
})
test('ZIP integrity failure during extraction cleans stage and keeps the project registry empty',async t=>{
  const f=await setup(t), file=f.base('损坏.zip')
  const marker='harmless-demo-payload-2026'
  await writeFixture(file,[['工作/先恢复.md','before'],['工作/正文.md',marker]])
  const data=await fs.readFile(file)
  const start=data.indexOf(marker)
  assert.ok(start>=0)
  data[start]^=0x01
  await fs.writeFile(file,data)
  const preview=await previewWorkspaceZip({file,parent:f.target})
  await assert.rejects(importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected:preview}),{code:'INVALID',message:/校验失败/})
  assert.deepEqual(await fs.readdir(f.target),[])
  assert.deepEqual(f.destination.projects(),[])
})
test('closed import UI cannot reuse a successful preview, and no registry write precedes confirmation',async t=>{
  const f=await setup(t)
  const file=f.base('工作.zip')
  const p=await f.project('first','工作')
  const handlers=new Map()
  const {registerProjectTransfer}=require('../src/project-transfer-ipc.cjs')
  registerProjectTransfer((name,fn)=>handlers.set(name,fn),{
    workspace:f.source,pickArchive:async()=>file,pickDestination:async()=>f.target,saveArchive:async()=>file
  })
  await assert.rejects(handlers.get('transferImport')('not-confirmed'),{code:'INVALID'})
  await handlers.get('transferExport')([p.id])
  const preview=await handlers.get('transferInspect')()
  assert.equal(f.source.projects().length,1)
  assert.deepEqual(await fs.readdir(f.target),[])
  const result=await handlers.get('transferImport')(preview.token)
  assert.equal(result.projects.length,1)
  assert.equal(f.source.projects().length,2)
  await assert.rejects(handlers.get('transferImport')(preview.token),{code:'INVALID'})
})
test('backup cannot include global application data or replace a previously exported ZIP',async t=>{
  const f=await setup(t)
  const p=await f.project('work','工作笔记')
  const privateRoot=path.join(p.root,'应用数据')
  const file=f.base('外部.zip')
  await fs.mkdir(privateRoot)
  await fs.writeFile(path.join(privateRoot,'settings.json'),'private example')
  const result=await createWorkspaceZip({workspace:f.source,ids:[p.id],file,privateRoot})
  assert.deepEqual(result.skipped,['工作笔记/应用数据'])
  const original=await fs.readFile(file)
  await assert.rejects(createWorkspaceZip({workspace:f.source,ids:[p.id],file}),{code:'EXISTS'})
  assert.deepEqual(await fs.readFile(file),original)
  assert.equal(await fs.stat(file).then(s=>s.isFile()),true)
})
test('restore never takes over a missing directory previously registered as another project',async t=>{
  const f=await setup(t), file=f.base('正常.zip')
  const importedRoot=path.join(f.target,'工作')
  await fs.mkdir(importedRoot)
  const old=await f.destination.add(importedRoot)
  await fs.rmdir(importedRoot)
  await writeFixture(file,[['工作/新笔记.md','# 新项目']])
  const next=await previewWorkspaceZip({workspace:f.destination,file,parent:f.target})
  assert.equal(next.projects[0].destination,'工作 (2)')
  const result=await importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected:next})
  assert.notEqual(result.projects[0].id,old.id)
  assert.equal(result.projects[0].name,'工作 (2)')
  assert.equal(f.destination.projects().length,2)
})

test('migration phases match actual scan, extraction and final registry write',async t=>{
  const f=await setup(t),file=f.base('阶段.zip'),p=await f.project('work','工作')
  const stages=[]
  await createWorkspaceZip({workspace:f.source,ids:[p.id],file,onPhase:x=>stages.push(x)})
  assert.deepEqual(stages,['scan','compress','publish'])
  stages.length=0
  const expected=await previewWorkspaceZip({file,parent:f.target,onPhase:x=>stages.push(x)})
  assert.deepEqual(stages,['validate'])
  stages.length=0
  await importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected,onPhase:x=>stages.push(x)})
  assert.deepEqual(stages,['validate','extract','register'])
})

test('the renderer can only reveal the exact last exported archive via an opaque token',async t=>{
  const f=await setup(t),file=f.base('显示.zip'),p=await f.project('work','工作')
  const handlers=new Map()
  const {registerProjectTransfer}=require('../src/project-transfer-ipc.cjs')
  let released,revealed
  const choice=new Promise(r=>{released=r})
  registerProjectTransfer((name,fn)=>handlers.set(name,fn),{
    workspace:f.source,saveArchive:()=>choice,revealArchive:absolute=>{revealed=absolute}
  })
  const transferring=handlers.get('transferExport')([p.id])
  const progress=handlers.get('transferProgress')
  assert.deepEqual(progress?.(),{kind:'export',phase:'choose'})
  released(file)
  const result=await transferring
  assert.equal(progress(),null)
  assert.equal(Object.values(result).includes(file),false)
  const reveal=handlers.get('transferReveal')
  await assert.rejects(reveal(file),{code:'INVALID'})
  assert.equal(revealed,undefined)
  assert.equal(await reveal(result.revealToken),true)
  assert.equal(revealed,await fs.realpath(file))
  await fs.rename(file,file+'.old')
  await fs.writeFile(file,'not the exported archive')
  await assert.rejects(reveal(result.revealToken),{code:'REVEAL'})
})

test('0.9.8 ZIP reopens project data after relocation; same-name roots stay isolated',async t=>{
  const f=await setup(t)
  const {registerProjectAppearance}=require('../src/project-appearance.cjs')
  const {registerNoteCollections}=require('../src/note-collections.cjs')
  const {readBookmarks,writeBookmarks}=require('../src/portable-bookmarks.cjs')
  const registrants=workspace=>{
    const handlers={}
    registerProjectAppearance((key,handler)=>handlers[key]=handler,{workspace})
    registerNoteCollections((key,handler)=>handlers[key]=handler,{workspace})
    return handlers
  }
  const from=registrants(f.source), to=registrants(f.destination)
  const projects=[await f.project('a','同名'),await f.project('b','同名')]
  const scratch='.appearance-1f8dfb69-13ed-4290-ba87-69c20cb5b273.tmp'
  const rel='日记/今朝.md'
  const privateRoot=path.join(projects[0].root,'app-data')
  await fs.mkdir(path.join(privateRoot,'drafts'),{recursive:true})
  await fs.writeFile(path.join(privateRoot,'drafts','never.md'),'unsaved draft, not portable')
  await fs.writeFile(path.join(privateRoot,'Preferences'),'machine preferences, not portable')
  const saved=[]
  for(const [i,p] of projects.entries()){
    await fs.mkdir(path.join(p.root,'日记'))
    const note='---\nstatus: Draft\npoints: '+i+'\n---\n# 收录 '+i+'\n\n已保存，随项目迁移。\n'
    await fs.writeFile(path.join(p.root,rel),note)
    const config={name:'手账 '+i,glyph:'book',color:i?'#37745C':'#442288',
      colors:i?['#37745C','#DDBB77']:['#442288'],paper:i?'dark':'light',
      translucency:60,grain:true,pins:[rel]}
    const project=await from.projectAppearanceWrite(p.id,null,config)
    const marks=[{id:'saved-'+i,name:'页边 '+i,kind:'split',anchor:{
      at:0,before:'',after:note.slice(0,12),stamp:'1:1:1',unique:true
    }}]
    const bookmark=await writeBookmarks(f.source,p.id,rel,null,marks)
    const view=await from['collections:create']({id:p.id,folder:'日记',name:'收录 '+i,fields:[
      {key:'status',label:'状态',type:'status',options:['Draft','Done']},
      {key:'points',label:'积分',type:'number'}
    ]})
    const viewRel=path.join('.inspiration','views',view.id+'.json')
    const viewBytes=await fs.readFile(path.join(p.root,viewRel))
    await fs.writeFile(path.join(p.root,'.inspiration',scratch),'interrupted write')
    saved.push({note,project,bookmark,view,viewRel,viewBytes})
  }
  // One and multiple projects use the same wire format. A pre-existing root
  // forces import to assign new paths without overwriting any local content.
  await fs.mkdir(path.join(f.target,'同名'))
  await fs.writeFile(path.join(f.target,'同名','首篇.md'),'must never be replaced')
  for(const count of [1,2]){
    const file=f.base('Portable-'+count+'.zip')
    const {projects:names,skipped}=await createWorkspaceZip({
      workspace:f.source,ids:projects.slice(0,count).map(p=>p.id),file,privateRoot
    })
    assert.equal(names.length,count)
    assert.equal(skipped.filter(p=>p.endsWith('/'+scratch)).length,count)
    const expected=await previewWorkspaceZip({workspace:f.destination,file,parent:f.target})
    const {projects:restored}=await importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected})
    assert.equal(restored.length,count)
    for(const [i,p] of restored.entries()){
      assert.notEqual(p.root,projects[i].root)
      const {note,project,bookmark,view,viewRel,viewBytes}=saved[i]
      assert.equal(await fs.readFile(path.join(p.root,rel),'utf8'),note)
      assert.deepEqual(await to.projectAppearanceRead(p.id),project)
      assert.deepEqual(await readBookmarks(f.destination,p.id,rel),bookmark)
      assert.deepEqual(await fs.readFile(path.join(p.root,viewRel)),viewBytes)
      assert.deepEqual(await to['collections:list']({id:p.id,folder:'日记'}),[view])
      const {rows}=await to['collections:read']({id:p.id,viewId:view.id})
      assert.deepEqual(rows.map(row=>[row.rel,row.fields]),[[rel,{status:'Draft',points:i}]])
      await to['collections:status']({id:p.id,viewId:view.id,rel,key:'status',base:rows[0].version,value:'Done'})
      assert.equal(await fs.readFile(path.join(p.root,rel),'utf8'),note.replace('Draft','"Done"'))
      assert.equal(await fs.readFile(path.join(projects[i].root,rel),'utf8'),note)
      await assert.rejects(fs.stat(path.join(p.root,'app-data')),{code:'ENOENT'})
      await assert.rejects(fs.stat(path.join(p.root,'.inspiration',scratch)),{code:'ENOENT'})
    }
  }
  assert.equal(await fs.readFile(path.join(f.target,'同名','首篇.md'),'utf8'),'must never be replaced')
})

test('unrecognized portable metadata round-trips byte-for-byte without preventing recovery of Markdown',async t=>{
  const f=await setup(t),file=f.base('待修复.zip')
  const unreadable='{"schema":999,"unexpected":true}\n'
  await writeFixture(file,[['工作/笔记.md','# 内容仍可恢复'],['工作/.inspiration/project.json',unreadable]])
  const expected=await previewWorkspaceZip({workspace:f.destination,file,parent:f.target})
  const {projects:[imported]}=await importWorkspaceZip({workspace:f.destination,file,parent:f.target,expected})
  assert.equal(await fs.readFile(path.join(imported.root,'笔记.md'),'utf8'),'# 内容仍可恢复')
  const {registerProjectAppearance}=require('../src/project-appearance.cjs')
  const handlers={}
  registerProjectAppearance((key,handler)=>handlers[key]=handler,{workspace:f.destination})
  await assert.rejects(handlers.projectAppearanceRead(imported.id),{code:'INVALID'})
  assert.equal(await fs.readFile(path.join(imported.root,'.inspiration','project.json'),'utf8'),unreadable)
})
