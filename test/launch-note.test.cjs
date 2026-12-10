const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const {NoteReader}=require('../src/note-reader.cjs')
const feature=()=>require('../src/launch-note.cjs')

test('desktop argv accepts literal Windows Markdown filenames with spaces and ignores Electron entry, device paths and other arguments',()=>{
  const win=path.win32
  const argv=['C:\\tools\\electron.exe','C:\\tools\\project.md','--trace-warnings','C:\\用户 数据\\工作笔记.MD','C:\\Notes\\a.md:stream.md','\\\\?\\C:\\Notes\\hidden.md','C:\\notes\\.inspiration\\config.md','relative.md','C:\\Notes\\file.md\\','C:\\Notes\\paper.png']
  assert.deepEqual(feature().launchNoteArgs(argv,{defaultApp:true,pathApi:win}),['C:\\用户 数据\\工作笔记.MD'])
  assert.deepEqual(feature().launchNoteArgs(['C:\\灵感.exe','C:\\Notes\\a.md'],{pathApi:win}),['C:\\Notes\\a.md'])
})

async function fixture(t){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-launch-'))
  t.after(()=>fs.rm(temp,{recursive:true,force:true}))
  const root=path.join(temp,'Notes'),sub=path.join(root,'专题'),other=path.join(temp,'NotesArchive')
  for(const dir of [sub,other,path.join(root,'.inspiration')])await fs.mkdir(dir,{recursive:true})
  const inner=path.join(sub,'记录.md'),outer=path.join(root,'读书.md'),external=path.join(other,'独立.md'),metadata=path.join(root,'.inspiration','内部.md')
  for(const file of [inner,outer,external,metadata])await fs.writeFile(file,'# '+path.basename(file,'.md'))
  const workspace=new Workspace(path.join(temp,'settings','projects.json'))
  const general=await workspace.add(root),nested=await workspace.add(sub)
  const reader=new NoteReader(path.join(temp,'settings','recents.json'))
  return {root,sub,inner,outer,external,workspace,reader,nested,general,metadata}
}

test('cold/warm pending files drain in order, prefer the innermost project, and use the real reader outside projects',async t=>{
  const d=await fixture(t)
  const pending=feature().createLaunchNotes()
  assert.equal(pending.enqueue([d.inner,d.inner]),1)
  assert.equal(pending.enqueue([d.external,d.outer]),2)
  const deps={workspace:d.workspace,readExternal:file=>d.reader.open(file)}
  const [inside,outside,outer]=await Promise.all([pending.next(deps),pending.next(deps),pending.next(deps)])
  assert.deepEqual(inside,{kind:'project',project:d.nested,rel:'记录.md'})
  assert.equal(outside.kind,'read')
  assert.equal(outside.record.text,'# 独立')
  assert.equal(outer.project.id,d.general.id)
  assert.equal((await d.reader.recent()).length,1)
  assert.equal(await pending.next(deps),null)
})

test('an invalid pending file cannot fall through to the external reader or block the following valid file',async t=>{
  const d=await fixture(t)
  const alias=path.join(d.root,'not-a-note.md')
  if(process.platform==='win32')await fs.mkdir(alias)
  else await fs.symlink(d.external,alias)
  const pending=feature().createLaunchNotes()
  assert.equal(pending.enqueue([alias,path.join(d.root,'missing.md'),d.metadata,d.outer]),3)
  const deps={workspace:d.workspace,readExternal:file=>d.reader.open(file)}
  assert.equal((await pending.next(deps)).kind,'error')
  assert.equal((await pending.next(deps)).kind,'error')
  assert.equal((await pending.next(deps)).project.id,d.general.id)
  assert.equal((await d.reader.recent()).length,0)
})
