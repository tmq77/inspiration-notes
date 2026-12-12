const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')

async function fixture(fn){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-intake-'))
  try{
    const root=path.join(temp,'笔记');await fs.mkdir(root)
    const ext=path.join(temp,'外部');await fs.mkdir(ext)
    const ws=new Workspace(path.join(temp,'settings.json'))
    const p=await ws.add(root)
    const actions={}
    const {registerNoteIntake}=require('../src/note-intake.cjs')
    const intake=registerNoteIntake((k,v)=>actions[k]=v,{workspace:ws,pickSources:()=>[path.join(ext,'会议')]})
    await fn({temp,ext,root,p,actions,intake})
  }finally{await fs.rm(temp,{recursive:true,force:true})}
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/m0kAAAAASUVORK5CYII=','base64')
async function file(root,name,value){const p=path.join(root,name);await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,value);return p}

test('preview plus explicit commit preserves a chosen tree and referenced local raster bytes only',()=>fixture(async ({ext,root,p,actions})=>{
  const md=Buffer.from('\uFEFF# 记录\r\n\r\n![照片][ref]\r\n\r\n[ref]: ../图/照%20片.png\r\n')
  const source=await file(ext,'会议/六月/例会.md',md)
  await file(ext,'会议/图/照 片.png',png)
  await file(ext,'会议/图/个人.png',Buffer.from('not referenced'))
  await file(ext,'会议/.inspiration/private.md','# do not import')
  await fs.mkdir(path.join(root,'收件箱'))
  const pick=await actions.intakePick('folders')
  const preview=await actions.intakeInspect(p.id,'收件箱',pick.token,'skip')
  assert.deepEqual(preview.items.map(i=>[i.target,i.status]),[['收件箱/会议/六月/例会.md','ready']])
  assert.deepEqual(await fs.readdir(path.join(root,'收件箱')),[])
  const done=await actions.intakeCommit(preview.token)
  assert.deepEqual(done.imported,['收件箱/会议/六月/例会.md'])
  assert.deepEqual(await fs.readFile(path.join(root,done.imported[0])),md)
  assert.deepEqual(await fs.readFile(path.join(root,'收件箱/会议/图/照 片.png')),png)
  assert.deepEqual(await fs.readFile(source),md)
  await assert.rejects(fs.stat(path.join(root,'收件箱/会议/图/个人.png')),{code:'ENOENT'})
  await assert.rejects(actions.intakeCommit(preview.token),{code:'INVALID'})
}))
test('same name default skips, and confirmed rename never overwrites a project file',()=>fixture(async ({ext,root,p,actions,intake})=>{
  const from=await file(ext,'甲.md','# new')
  const old=await file(root,'甲.md','# old')
  const {token}=intake.grant([from])
  const skip=await actions.intakeInspect(p.id,'',token,'skip')
  assert.equal(skip.items[0].status,'skipped')
  assert.deepEqual((await actions.intakeCommit(skip.token)).imported,[])
  const rename=await actions.intakeInspect(p.id,'',token,'rename')
  assert.deepEqual(rename.items.map(x=>[x.target,x.status]),[['甲 (2).md','renamed']])
  assert.deepEqual((await actions.intakeCommit(rename.token)).imported,['甲 (2).md'])
  assert.equal(await fs.readFile(old,'utf8'),'# old')
  assert.equal(await fs.readFile(from,'utf8'),'# new')
}))
test('source changes and destination races fail closed before committing',()=>fixture(async ({ext,root,p,actions,intake})=>{
  const from=await file(ext,'x.md','# first')
  const {token}=intake.grant([from])
  await assert.rejects(actions.intakeInspect(p.id,'',from,'skip'),{code:'INVALID'})
  const before=await actions.intakeInspect(p.id,'',token,'skip')
  await fs.writeFile(from,'# second')
  await assert.rejects(actions.intakeCommit(before.token),{code:'CONFLICT'})
  await assert.rejects(fs.stat(path.join(root,'x.md')),{code:'ENOENT'})
  const fresh=await actions.intakeInspect(p.id,'',token,'skip')
  const other=await file(root,'x.md','# concurrent')
  await assert.rejects(actions.intakeCommit(fresh.token),{code:'CONFLICT'})
  assert.equal(await fs.readFile(other,'utf8'),'# concurrent')
}))
test('symlink and assets beyond the source grant are never followed or silently used',t=>fixture(async ({temp,ext,root,p,actions,intake})=>{
  const outside=await file(temp,'secret.png',png)
  const truth=await file(ext,'冲突.png',png)
  await file(root,'冲突.png',Buffer.from('conflicting'))
  let alias='跳转.png'
  try{await fs.symlink(outside,path.join(ext,alias),'file')}
  catch(error){
    if(process.platform!=='win32'||error.code!=='EPERM')throw error
    t.diagnostic('Windows file symlink privilege unavailable, testing an external image via a directory junction')
    const redirected=await file(temp,'外部图片/跳转.png',png)
    await fs.symlink(path.dirname(redirected),path.join(ext,'链接'),'junction')
    alias='链接/跳转.png'
  }
  const from=await file(ext,'测试.md','![跨界](../secret.png)\n![符号链接]('+alias+')\n![冲突](冲突.png)')
  const {token}=intake.grant([from])
  const plan=await actions.intakeInspect(p.id,'',token,'skip')
  assert.equal(plan.items[0].status,'skipped')
  assert.ok(plan.warnings.some(x=>x.includes('冲突.png')))
  assert.ok(plan.warnings.some(x=>x.includes('跨出')))
  assert.ok(plan.warnings.some(x=>x.includes('跳转.png')))
  assert.deepEqual((await actions.intakeCommit(plan.token)).imported,[])
  assert.equal(await fs.readFile(path.join(root,'冲突.png'),'utf8'),'conflicting')
  assert.deepEqual(await fs.readFile(truth),png)
}))

test('overlapping selections preserve the chosen folder rather than detach one note',()=>fixture(async ({ext,root,p,actions,intake})=>{
  const note=await file(ext,'选区/下层/重叠.md','# note')
  const token=intake.grant([note,path.join(ext,'选区')]).token
  const plan=await actions.intakeInspect(p.id,'',token,'skip')
  assert.deepEqual(plan.items.map(i=>i.target),['选区/下层/重叠.md'])
  assert.deepEqual((await actions.intakeCommit(plan.token)).imported,['选区/下层/重叠.md'])
  await assert.rejects(fs.stat(path.join(root,'重叠.md')),{code:'ENOENT'})
}))
test('folder rename retains relative images and a pre-existing same name tree',()=>fixture(async ({ext,root,p,actions,intake})=>{
  await file(ext,'项目/子/入.md','![例图](../图.png)')
  await file(ext,'项目/图.png',png)
  const old=await file(root,'项目/子/入.md','# old')
  const token=intake.grant([path.join(ext,'项目')]).token
  const plan=await actions.intakeInspect(p.id,'',token,'rename')
  assert.equal(plan.items[0].target,'项目 (2)/子/入.md')
  assert.deepEqual((await actions.intakeCommit(plan.token)).imported,['项目 (2)/子/入.md'])
  assert.equal(await fs.readFile(old,'utf8'),'# old')
  assert.deepEqual(await fs.readFile(path.join(root,'项目 (2)/图.png')),png)
}))
test('an existing byte-identical raster is reused; code-fence image examples are never read',()=>fixture(async ({ext,root,p,actions,intake})=>{
  const from=await file(ext,'入.md','![valid](same.png)\n\n```md\n![example](../not-allowed.png)\n```\n')
  await file(ext,'same.png',png)
  const existing=await file(root,'same.png',png)
  const ino=(await fs.stat(existing)).ino
  const token=intake.grant([from]).token
  const plan=await actions.intakeInspect(p.id,'',token,'skip')
  assert.equal(plan.items[0].status,'ready')
  assert.ok(!plan.warnings.some(x=>x.includes('not-allowed')))
  assert.deepEqual((await actions.intakeCommit(plan.token)).imported,['入.md'])
  assert.equal((await fs.stat(existing)).ino,ino)
}))
