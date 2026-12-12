const test=require('node:test')
const assert=require('node:assert/strict')
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const {Workspace}=require('../src/workspace.cjs')
const {registerNoteTagActions}=require('../src/note-tags-ipc.cjs')

test('project tag IPC reads only bounded headers from real Markdown files beneath selected project', async t=>{
  const sandbox=await fs.mkdtemp(path.join(os.tmpdir(),'note-tags-'))
  t.after(()=>fs.rm(sandbox,{recursive:true,force:true}))
  const a=path.join(sandbox,'a'),b=path.join(sandbox,'b')
  await fs.mkdir(a)
  await fs.mkdir(b)
  const workspace=new Workspace(path.join(sandbox,'settings.json'))
  const [{id},{id:other}]=await workspace.addMany([a,b])
  const handlers={}
  registerNoteTagActions((name,fn)=>{handlers[name]=fn},{workspace})
  await fs.writeFile(path.join(a,'first.md'),'\uFEFF---\r\ntags: [first]\r\n---\r\nA body that must not be sent')
  await fs.writeFile(path.join(a,'plain.md'),'Plain body includes a fake header\n---\ntags: [fake]\n---')
  await fs.writeFile(path.join(a,'huge.md'),'---\ntext: '+ 'x'.repeat(17_000)+'\n---\nBODY')
  await fs.writeFile(path.join(b,'other.md'),'---\ntags: [external]\n---\nBODY')
  await fs.link(path.join(b,'other.md'),path.join(a,'hardlink.md'))
  await fs.symlink(b,path.join(a,'linked-folder'),process.platform==='win32'?'junction':'dir')
  const result=await handlers.noteTagHeads(id)
  assert.deepEqual(result,{entries:[{rel:'first.md',head:'\uFEFF---\r\ntags: [first]\r\n---\r\n'}],truncated:true})
  await fs.unlink(path.join(a,'hardlink.md'))
  assert.deepEqual(await handlers.noteTagHeads(id),result)
  await t.test('a direct file symlink cannot expose tags from a second project',async child=>{
    try{await fs.symlink(path.join(b,'other.md'),path.join(a,'link.md'),'file')}
    catch(error){
      if(process.platform==='win32'&&error.code==='EPERM')return child.skip('Windows file symlink privilege unavailable')
      throw error
    }
    assert.deepEqual(await handlers.noteTagHeads(id),result)
  })
  assert.deepEqual(await handlers.noteTagHeads(other),{entries:[{rel:'other.md',head:'---\ntags: [external]\n---\n'}],truncated:false})
  await assert.rejects(handlers.noteTagHeads('bad'))
})
