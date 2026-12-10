const test=require('node:test')
const assert=require('node:assert/strict')
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const {Workspace}=require('../src/workspace.cjs')
const {registerNoteCollections}=require('../src/note-collections.cjs')
const {createWorkspaceZip,previewWorkspaceZip,importWorkspaceZip}=require('../src/project-transfer.cjs')

test('folder collection stores portable configuration and edits status only with a matching version',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'collection-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const root=path.join(dir,'project')
  await fs.mkdir(path.join(root,'notes','sub'),{recursive:true})
  const workspace=new Workspace(path.join(dir,'roots.json'))
  const {id}=await workspace.add(root)
  const note=path.join(root,'notes','alpha.md')
  const original='\uFEFF---\r\nstatus: "Draft" # keep me\r\npoints: 4\r\ntags: [x, y]\r\n---\r\nBody\nkeep mixed EOL\r\n'
  await fs.writeFile(note,original)
  await fs.writeFile(path.join(root,'notes','sub','ignored.md'),'Do not descend')
  await fs.writeFile(path.join(root,'notes','beta.md'),'no fields')
  await fs.writeFile(path.join(root,'notes','quoted.md'),"---\n'status': 'Draft'\n---\n")
  await fs.writeFile(path.join(root,'notes','flow.md'),'---\n{status: Draft, title: Example}\n---\n')
  const handlers={}
  registerNoteCollections((name,fn)=>{handlers[name]=fn},{workspace})
  const call=(op,args={})=>handlers['collections:'+op]({id,...args})
  const fields=[{key:'status',label:'状态',type:'status',options:['Draft','Done']},{key:'points',label:'积分',type:'number'},{key:'tags',label:'标签',type:'list'}]
  const view=await call('create',{folder:'notes',name:'任务',fields})
  const viewId=view.id
  const saved=JSON.parse(await fs.readFile(path.join(root,'.inspiration','views',viewId+'.json'),'utf8'))
  assert.equal(saved.folder,'notes');assert(!JSON.stringify(saved).includes(root))
  assert.deepEqual((await call('list',{folder:'notes'})).map(x=>x.id),[viewId])
  const {rows}=await call('read',{viewId})
  const [alpha,beta,flow,quoted]=rows
  assert.equal(alpha.title,'alpha');assert.deepEqual(alpha.fields,{status:'Draft',points:4,tags:['x','y']})
  assert.equal(beta.rel,'notes/beta.md');assert.equal(flow.title,'Example')
  await assert.rejects(call('status',{viewId,rel:'notes/alpha.md',key:'points',base:alpha.version,value:'Done'}),{code:'INVALID'})
  await assert.rejects(call('status',{viewId,rel:'notes/sub/ignored.md',key:'status',base:alpha.version,value:'Done'}),{code:'INVALID'})
  await assert.rejects(call('status',{viewId,rel:'notes/flow.md',key:'status',base:flow.version,value:'Done'}),{code:'UNSUPPORTED'})
  await call('status',{viewId,rel:'notes/quoted.md',key:'status',base:quoted.version,value:'Done'})
  await call('status',{viewId,rel:'notes/alpha.md',key:'status',base:alpha.version,value:'Done'})
  assert.equal(await fs.readFile(note,'utf8'),original.replace('"Draft"','"Done"'))
  await assert.rejects(call('status',{viewId,rel:'notes/alpha.md',key:'status',base:alpha.version,value:'Draft'}),{code:'CONFLICT'})
  await call('status',{viewId,rel:'notes/beta.md',key:'status',base:beta.version,value:'Done'})
  assert.equal(await fs.readFile(path.join(root,'notes','beta.md'),'utf8'),'---\nstatus: "Done"\n---\nno fields')
})

test('portable saved order/filter and guarded prefix version reject external changes after the inspected prefix',async t=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'collection-version-'))
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
  const root=path.join(tmp,'source'),dest=path.join(tmp,'copied')
  await fs.mkdir(root)
  const ws=new Workspace(path.join(tmp,'registry.json'))
  const {id}=await ws.add(root)
  const target=path.join(root,'a.md')
  const content='---\r\nstatus: Draft # original\r\n---\r\n'+'.'.repeat(20_000)+'A'
  await fs.writeFile(target,content)
  const handlers={}
  registerNoteCollections((name,fn)=>{handlers[name]=fn},{workspace:ws})
  const create=(project,options)=>handlers['collections:create']({id:project,...options})
  const read=(project,viewId)=>handlers['collections:read']({id:project,viewId})
  const options={folder:'',name:'首页',fields:[{key:'status',label:'状态',type:'status',options:['Draft','Done']}],
    sort:{key:'status',descending:true},filter:{key:'status',query:'D'}}
  const view=await create(id,options)
  const first=(await read(id,view.id)).rows[0]
  assert.equal(first.fields.status,'Draft')
  const stats=await fs.stat(target)
  await fs.writeFile(target,content.slice(0,-1)+'B')
  await fs.utimes(target,stats.atime,stats.mtime)
  await assert.rejects(handlers['collections:status']({id,viewId:view.id,rel:'a.md',key:'status',base:first.version,value:'Done'}),{code:'CONFLICT'})
  await assert.rejects(create(id,{...options,viewId:view.id,sort:{key:'not_a_field',descending:true}}),{code:'INVALID'})
  await fs.cp(root,dest,{recursive:true})
  const imported=await ws.add(dest)
  const other=await read(imported.id,view.id)
  assert.deepEqual(other.view,view)
  assert.equal(other.rows[0].rel,'a.md')
  assert.notEqual(other.rows[0].version,first.version)
})

async function relocationFixture(t){
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'collection-relocate-'))
  t.after(()=>fs.rm(temp,{recursive:true,force:true}))
  const root=path.join(temp,'project')
  for(const dir of ['Reading/2026','Reading-notes','Destination'])
    await fs.mkdir(path.join(root,dir),{recursive:true})
  await fs.writeFile(path.join(root,'Reading','2026','RIGHT.md'),'---\nstatus: Draft\n---\noriginal')
  const workspace=new Workspace(path.join(temp,'registry.json'))
  const {id}=await workspace.add(root)
  const handlers={}
  registerNoteCollections((name,fn)=>{handlers[name]=fn},{workspace})
  const call=(op,args={})=>handlers['collections:'+op]({id,...args})
  const create=folder=>call('create',{folder,name:'Saved view',fields:[{key:'status',label:'Status',type:'status',options:['Draft','Done']}],
    sort:{key:'status',descending:true},filter:{key:'status',query:'Draft'}})
  const exact=await create('Reading'), nested=await create('Reading/2026'), sibling=await create('Reading-notes')
  return {root,workspace,id,call,exact,nested,sibling}
}

test('directory relocation rebases exact and descendant collections; old-path reuse must not expose or modify unrelated notes',async t=>{
  const {root,workspace,id,call,exact,nested,sibling}=await relocationFixture(t)
  const moved=await workspace.relocate(id,'Reading','dir','Destination','Archive')
  assert.equal(moved,'Destination/Archive')
  assert.deepEqual(await call('list',{folder:moved}),[{...exact,folder:moved}])
  assert.deepEqual(await call('list',{folder:'Reading-notes'}),[sibling])
  await fs.mkdir(path.join(root,'Reading','2026'),{recursive:true})
  const wrong=path.join(root,'Reading','2026','WRONG.md')
  await fs.writeFile(wrong,'---\nstatus: Draft\n---\nunrelated')
  assert.deepEqual(await call('list',{folder:'Reading/2026'}),[])
  const relocated=await call('read',{viewId:nested.id})
  assert.deepEqual(relocated.view,{...nested,folder:moved+'/2026'})
  assert.deepEqual(relocated.rows.map(row=>row.rel),[moved+'/2026/RIGHT.md'])
  await assert.rejects(call('status',{viewId:nested.id,rel:'Reading/2026/WRONG.md',key:'status',base:relocated.rows[0].version,value:'Done'}),{code:'INVALID'})
  await call('status',{viewId:nested.id,rel:relocated.rows[0].rel,key:'status',base:relocated.rows[0].version,value:'Done'})
  assert.match(await fs.readFile(path.join(root,relocated.rows[0].rel),'utf8'),/status: "Done"/)
  assert.match(await fs.readFile(wrong,'utf8'),/status: Draft/)
  const file=root+'-archive.zip',parent=root+'-incoming'
  await fs.mkdir(parent)
  await createWorkspaceZip({workspace,ids:[id],file})
  const expected=await previewWorkspaceZip({file,parent})
  const {projects:[other]}=await importWorkspaceZip({workspace,file,parent,expected})
  const otherHandlers={}
  registerNoteCollections((name,fn)=>{otherHandlers[name]=fn},{workspace})
  const imported=await otherHandlers['collections:read']({id:other.id,viewId:nested.id})
  assert.deepEqual(imported.view,relocated.view)
  assert.deepEqual(imported.rows.map(row=>[row.rel,row.fields.status]),[[moved+'/2026/RIGHT.md','Done']])
})

test('failure publishing the second rebased collection restores files and all original view paths',async t=>{
  const {root,workspace,id,call,exact,nested}=await relocationFixture(t)
  const rename=fs.rename
  let metadataWrites=0
  const configDir=path.join(root,'.inspiration','views')+path.sep
  t.mock.method(fs,'rename',async (from,to)=>{
    if(to.startsWith(configDir)&&/\.json$/.test(to)&&++metadataWrites===2)
      throw Object.assign(new Error('synthetic metadata write failure'),{code:'EACCES'})
    return rename(from,to)
  })
  await assert.rejects(workspace.relocate(id,'Reading','dir','Destination','Archive'),{code:'EACCES'})
  assert.equal(await fs.readFile(path.join(root,'Reading','2026','RIGHT.md'),'utf8'),'---\nstatus: Draft\n---\noriginal')
  await assert.rejects(fs.lstat(path.join(root,'Destination','Archive')),{code:'ENOENT'})
  assert.deepEqual((await call('read',{viewId:exact.id})).view,exact)
  assert.deepEqual((await call('read',{viewId:nested.id})).view,nested)
  assert.equal(metadataWrites,3,'restore the metadata that was changed before the injected failure')
  assert.equal((await fs.readdir(configDir)).length,3,'no pending guard or temp files after clean rollback')
})

test('blocked rollback leaves a portable guard and must not retarget a collection to a reused source path',async t=>{
  const {root,workspace,id,call,nested}=await relocationFixture(t)
  const rename=fs.rename
  const configDir=path.join(root,'.inspiration','views')+path.sep
  t.mock.method(fs,'rename',async (from,to)=>{
    if(to.startsWith(configDir)&&/\.json$/.test(to)&&!to.endsWith('.pending-folder-move.json')){
      const wrong=path.join(root,'Reading','2026','WRONG.md')
      await fs.mkdir(path.dirname(wrong),{recursive:true})
      await fs.writeFile(wrong,'---\nstatus: Draft\n---\nunrelated')
      throw Object.assign(new Error('synthetic metadata write failure and occupied source'),{code:'EACCES'})
    }
    return rename(from,to)
  })
  await assert.rejects(workspace.relocate(id,'Reading','dir','Destination','Archive'),{code:'COLLECTION_MOVE_PENDING'})
  assert.match(await fs.readFile(path.join(root,'Destination','Archive','2026','RIGHT.md'),'utf8'),/original/)
  await assert.rejects(call('list',{folder:'Reading/2026'}),{code:'COLLECTION_MOVE_PENDING'})
  await assert.rejects(call('read',{viewId:nested.id}),{code:'COLLECTION_MOVE_PENDING'})
  await assert.rejects(call('status',{viewId:nested.id,rel:'Reading/2026/WRONG.md',key:'status',base:'stale',value:'Done'}),{code:'COLLECTION_MOVE_PENDING'})
  assert.match(await fs.readFile(path.join(root,'Reading','2026','WRONG.md'),'utf8'),/status: Draft/)
})

test('rejects an app move into a path still held by an external-move orphan collection',async t=>{
  const {root,workspace,id,call,nested}=await relocationFixture(t)
  await fs.mkdir(path.join(root,'Destination','Archive','2026'),{recursive:true})
  await call('create',{folder:'Destination/Archive/2026',name:'Old unrelated view',fields:[]})
  await fs.rename(path.join(root,'Destination','Archive'),path.join(root,'Destination','ExternalArchive'))
  await assert.rejects(workspace.relocate(id,'Reading','dir','Destination','Archive'),{code:'CONFLICT'})
  assert.equal((await call('read',{viewId:nested.id})).rows[0].rel,'Reading/2026/RIGHT.md')
  await assert.rejects(fs.lstat(path.join(root,'Destination','Archive')),{code:'ENOENT'})
})

test('a failed journal sync aborts the folder move without leaving healthy collections disabled',async t=>{
  const {root,workspace,id,call,nested}=await relocationFixture(t)
  const open=fs.open
  t.mock.method(fs,'open',async (file,...args)=>{
    const handle=await open(file,...args)
    if(path.basename(file)==='.pending-folder-move.json')
      t.mock.method(handle,'sync',async()=>{throw Object.assign(new Error('synthetic disk error'),{code:'EIO'})})
    return handle
  })
  await assert.rejects(workspace.relocate(id,'Reading','dir','Destination','Archive'),{code:'EIO'})
  assert.match(await fs.readFile(path.join(root,'Reading','2026','RIGHT.md'),'utf8'),/original/)
  assert.equal((await call('read',{viewId:nested.id})).view.folder,'Reading/2026')
})
