const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {Workspace}=require('../src/workspace.cjs')

async function setup(t){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'quick-drafts-'))
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
  const root=path.join(tmp,'手账'),other=path.join(tmp,'工作'),dir=path.join(tmp,'local')
  await fs.mkdir(root);await fs.mkdir(other)
  const workspace=new Workspace(path.join(tmp,'projects.json'))
  const [a,b]=await workspace.addMany([root,other])
  const {registerQuickDrafts}=require('../src/quick-drafts.cjs')
  const restart=()=>{
    const api={}
    registerQuickDrafts((name,action)=>{api[name]=action},{workspace,dir})
    return api
  }
  return {root,other,dir,workspace,a:a.id,b:b.id,restart,...restart()}
}

test('quick drafts survive restart, remain separate by scope and never create project files',async t=>{
  const f=await setup(t),id=randomUUID()
  assert.deepEqual(await f.quickDraftList(null),[])
  const a=await f.quickDraftSave(f.a,{id,version:null,text:'明天\n整理'})
  const b=await f.quickDraftSave(f.b,{id,text:'工作项目'})
  const local=await f.quickDraftSave(null,{text:'未打开项目'})
  assert.equal(a.id,id)
  assert.match(local.id,/^[a-f0-9-]{36}$/)
  assert.equal(a.created,a.updated)
  const reopened=f.restart()
  assert.deepEqual(await reopened.quickDraftList(f.a),[a])
  assert.deepEqual(await reopened.quickDraftList(f.b),[b])
  assert.deepEqual(await reopened.quickDraftList(null),[local])
  await assert.rejects(reopened.quickDraftRemove(f.b,id,a.version),{code:'CONFLICT'})
  assert.deepEqual(await fs.readdir(f.root),[])
  assert.deepEqual(await fs.readdir(f.other),[])
})

test('retries are idempotent, stale saves and deletes are rejected and clearing text keeps the entry',async t=>{
  const f=await setup(t),id=randomUUID(),request={id,text:'初稿',version:null}
  const a=await f.quickDraftSave(f.a,request)
  assert.deepEqual(await f.quickDraftSave(f.a,request),a)
  await assert.rejects(f.quickDraftSave(f.a,{...request,text:'新建冲突'}),{code:'CONFLICT'})
  const edits=await Promise.allSettled(['新的文字','另一个窗口'].map(text=>f.quickDraftSave(f.a,{...a,text})))
  assert.equal(edits[0].status,'fulfilled')
  assert.equal(edits[1].reason.code,'CONFLICT')
  const saved=edits[0].value
  assert.deepEqual(await f.quickDraftSave(f.a,{...a,text:saved.text}),saved)
  assert.equal(saved.created,a.created)
  assert.ok(saved.updated>a.updated)
  await assert.rejects(f.quickDraftRemove(f.a,id,a.version),{code:'CONFLICT'})
  const empty=await f.quickDraftSave(f.a,{...saved,text:''})
  assert.deepEqual(await f.restart().quickDraftList(f.a),[empty])
  assert.equal(await f.quickDraftRemove(f.a,id,empty.version),true)
  await assert.rejects(f.quickDraftSave(f.a,{...empty,text:'过期更新'}),{code:'CONFLICT'})
  assert.deepEqual(await f.quickDraftList(f.a),[])
})

test('publishing cannot overwrite notes, cross active projects or use stale content',async t=>{
  const f=await setup(t)
  const a=await f.quickDraftSave(f.a,{text:'原文'})
  const next=await f.quickDraftSave(f.a,{...a,text:'# 第一篇\r\n\r\n新的正文'})
  await fs.mkdir(path.join(f.root,'随笔'))
  const target=path.join(f.root,'随笔','今天.md')
  await fs.writeFile(target,'别人写的')
  const publish=(project,parent,title,version=next.version)=>f.quickDraftPublish(f.a,a.id,version,project,parent,title)
  await assert.rejects(publish(f.a,'','旧稿',a.version),{code:'CONFLICT'})
  await assert.rejects(publish(f.b,'','跨项目'),{code:'INVALID'})
  await assert.rejects(publish(f.a,'../工作','越界'),{code:'INVALID'})
  await assert.rejects(publish(f.a,'','.隐藏'),{code:'INVALID'})
  await assert.rejects(publish(f.a,'随笔','今天'),{code:'EEXIST'})
  assert.equal(await fs.readFile(target,'utf8'),'别人写的')
  assert.deepEqual(await f.quickDraftList(f.a),[next])
  assert.deepEqual(await f.restart().quickDraftPublish(f.a,a.id,next.version,f.a,'随笔','明天'),{rel:'随笔/明天.md',retained:false})
  assert.equal(await fs.readFile(path.join(f.root,'随笔','明天.md'),'utf8'),next.text)
  assert.deepEqual(await f.quickDraftList(f.a),[])
  assert.deepEqual(await fs.readdir(f.other),[])
})

test('an offline project keeps its drafts and a local draft can be published to a chosen project',async t=>{
  const f=await setup(t)
  const record=await f.quickDraftSave(f.a,{text:'离线时的想法'})
  await fs.rename(f.root,f.root+'-offline')
  await assert.rejects(f.quickDraftPublish(f.a,record.id,record.version,f.a,'','想法'),{code:'ENOENT'})
  assert.deepEqual(await f.restart().quickDraftList(f.a),[record])
  const local=await f.quickDraftSave(null,{text:'随时记录'})
  assert.deepEqual(await f.quickDraftPublish(null,local.id,local.version,f.b,'','新想法.md'),{rel:'新想法.md',retained:false})
  assert.equal(await fs.readFile(path.join(f.other,'新想法.md'),'utf8'),'随时记录')
  assert.deepEqual(await f.quickDraftList(null),[])
})

test('only an unregistered project can join local recovery and migrate, registration is rechecked',async t=>{
  const f=await setup(t),id=randomUUID()
  const local=await f.quickDraftSave(null,{id,text:'本机'})
  const a=await f.quickDraftSave(f.a,{id,text:'待迁移的想法'})
  const b=await f.quickDraftSave(f.b,{id,text:'另一个项目的私有文字'})
  const registered=f.workspace.roots
  f.workspace.roots=registered.filter(p=>p.id!==f.a)
  const rows=await f.restart().quickDraftList(null)
  assert.equal(rows.length,2)
  assert.deepEqual(rows.find(r=>r.orphanProject),{...a,orphanProject:f.a})
  assert.deepEqual(await f.quickDraftList(f.b),[b])
  f.workspace.roots=registered
  assert.deepEqual(await f.quickDraftList(null),[local])
  const migrate=()=>f.quickDraftPublish(f.a,id,a.version,f.b,'','迁移')
  await assert.rejects(migrate(),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(f.other),[])
  f.workspace.roots=registered.filter(p=>p.id!==f.a)
  assert.deepEqual(await migrate(),{rel:'迁移.md',retained:false})
  assert.equal(await fs.readFile(path.join(f.other,'迁移.md'),'utf8'),a.text)
  assert.deepEqual(await f.quickDraftList(null),[local])
  assert.deepEqual(await f.quickDraftList(f.b),[b])
})

test('a redirected local store cannot create records in a project',async t=>{
  const f=await setup(t)
  await fs.symlink(f.root,f.dir,'junction')
  await assert.rejects(f.quickDraftSave(f.a,{text:'不会进入项目'}),{code:'INVALID'})
  await assert.rejects(f.quickDraftList(null),{code:'INVALID'})
  await assert.rejects(f.quickDraftList(null,{recover:true}),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(f.root),[])
})

test('recovery isolates damaged records without weakening strict listing, updates or deletion',async t=>{
  const f=await setup(t)
  assert.deepEqual(await f.quickDraftList(f.a,{recover:true}),{records:[],skipped:0})
  const damaged=await f.quickDraftSave(f.a,{text:'坏稿'})
  const good=await f.quickDraftSave(f.a,{text:'完整的随手记'})
  const [folder]=await fs.readdir(f.dir)
  const file=path.join(f.dir,folder,damaged.id+'.quick')
  await fs.writeFile(file,'{')
  await assert.rejects(f.quickDraftList(f.a),{code:'INVALID'})
  await assert.rejects(f.quickDraftList(f.a,{recover:false}),{code:'INVALID'})
  assert.deepEqual(await f.restart().quickDraftList(f.a,{recover:true}),{records:[good],skipped:1})
  await assert.rejects(f.quickDraftSave(f.a,{...damaged,text:'尝试覆盖'}),{code:'INVALID'})
  await assert.rejects(f.quickDraftRemove(f.a,damaged.id,damaged.version),{code:'INVALID'})
  await assert.rejects(f.quickDraftPublish(f.a,damaged.id,damaged.version,f.a,'','损坏'),{code:'INVALID'})
  assert.equal(await fs.readFile(file,'utf8'),'{')
  assert.deepEqual(await fs.readdir(f.root),[])
})

test('recovery skips unsafe and oversized entries while keeping them in the storage quota',async t=>{
  const f=await setup(t)
  const good=await f.quickDraftSave(null,{text:'保留的随手记'})
  const [folder]=await fs.readdir(f.dir)
  const oversized=path.join(f.dir,folder,randomUUID()+'.quick')
  await fs.writeFile(oversized,'')
  await fs.truncate(oversized,17*1024*1024)
  await assert.rejects(f.quickDraftList(null),{code:'LIMIT'})
  await assert.rejects(f.quickDraftSave(null,{text:'不能绕过容量检查'}),{code:'LIMIT'})
  const badDir=path.join(f.dir,folder,randomUUID()+'.quick')
  await fs.mkdir(badDir)
  assert.deepEqual(await f.quickDraftList(null,{recover:true}),{records:[good],skipped:2})
  assert.equal((await fs.stat(oversized)).size,17*1024*1024)
  assert.ok((await fs.stat(badDir)).isDirectory())
})

test('local recovery includes readable orphan records and excludes registered projects',async t=>{
  const f=await setup(t)
  const orphan=await f.quickDraftSave(f.a,{text:'失联稿件'})
  const damaged=await f.quickDraftSave(f.a,{text:'损坏稿件'})
  const [folder]=await fs.readdir(f.dir)
  await fs.writeFile(path.join(f.dir,folder,damaged.id+'.quick'),'{')
  const local=await f.quickDraftSave(null,{text:'本机稿件'})
  await f.quickDraftSave(f.b,{text:'已登记的另一项目'})
  assert.deepEqual(await f.quickDraftList(null,{recover:true}),{records:[local],skipped:0})
  f.workspace.roots=f.workspace.roots.filter(p=>p.id!==f.a)
  await assert.rejects(f.quickDraftList(null),{code:'INVALID'})
  const {records,skipped}=await f.quickDraftList(null,{recover:true})
  assert.equal(skipped,1)
  assert.equal(records.length,2)
  assert.deepEqual(records.find(r=>!r.orphanProject),local)
  assert.deepEqual(records.find(r=>r.orphanProject),{...orphan,orphanProject:f.a})
})

test('restoring the original project while publication is queued blocks a stale migration',async t=>{
  const f=await setup(t)
  const a=await f.quickDraftSave(f.a,{text:'只属于手账'})
  const registered=f.workspace.roots
  f.workspace.roots=registered.filter(p=>p.id!==f.a)
  const run=f.workspace.run.bind(f.workspace)
  f.workspace.run=task=>run(()=>{f.workspace.roots=registered;return task()})
  await assert.rejects(f.quickDraftPublish(f.a,a.id,a.version,f.b,'','不可迁移'),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(f.other),[])
  assert.deepEqual(await f.quickDraftList(f.a),[a])
})

test('a racing destination and a change after publication both preserve the local draft',async t=>{
  const f=await setup(t)
  const a=await f.quickDraftSave(null,{text:'保留这一版'})
  const publish=title=>f.quickDraftPublish(null,a.id,a.version,f.a,'',title)
  const move=f.workspace.moveNoReplace
  f.workspace.moveNoReplace=async(src,dst)=>{
    await fs.writeFile(dst,'外部新建',{flag:'wx'})
    return move(src,dst)
  }
  await assert.rejects(publish('已被占用'),{code:'EEXIST'})
  assert.equal(await fs.readFile(path.join(f.root,'已被占用.md'),'utf8'),'外部新建')
  f.workspace.moveNoReplace=async(src,dst)=>{
    await move(src,dst)
    await fs.writeFile(dst,'外部修改')
  }
  assert.deepEqual(await publish('保存时修改'),{rel:'保存时修改.md',retained:true})
  assert.equal(await fs.readFile(path.join(f.root,'保存时修改.md'),'utf8'),'外部修改')
  assert.deepEqual(await f.restart().quickDraftList(null),[a])
})

test('external changes to a quick draft invalidate older editing and publication requests',async t=>{
  const f=await setup(t)
  const a=await f.quickDraftSave(f.a,{text:'原文'})
  const [folder]=await fs.readdir(f.dir)
  const file=path.join(f.dir,folder,a.id+'.quick')
  await fs.appendFile(file,' 外部修改')
  await assert.rejects(f.quickDraftSave(f.a,{...a,text:'另一份文字'}),{code:'CONFLICT'})
  await assert.rejects(f.quickDraftPublish(f.a,a.id,a.version,f.a,'','笔记'),{code:'CONFLICT'})
  assert.equal((await f.quickDraftList(f.a))[0].text,'原文 外部修改')
  await fs.writeFile(file,'{')
  await assert.rejects(f.quickDraftSave(f.a,{...a,text:'仍不能覆盖'}),{code:'INVALID'})
  assert.equal(await fs.readFile(file,'utf8'),'{')
  assert.deepEqual(await fs.readdir(f.root),[])
})

test('a changed draft is never removed when project publication finishes',async t=>{
  const f=await setup(t)
  const original=await f.quickDraftSave(f.a,{text:'已确认的原稿'})
  const write=f.workspace.noteFromTemplate.bind(f.workspace)
  f.workspace.noteFromTemplate=async(...args)=>{
    const rel=await write(...args)
    await f.restart().quickDraftSave(f.a,{...original,text:'发布时的较新内容'})
    return rel
  }
  const result=await f.quickDraftPublish(f.a,original.id,original.version,f.a,'','记录')
  assert.deepEqual(result,{rel:'记录.md',retained:true})
  assert.equal(await fs.readFile(path.join(f.root,result.rel),'utf8'),original.text)
  assert.equal((await f.quickDraftList(f.a))[0].text,'发布时的较新内容')
})

test('bad input, write failures and unsafe destinations leave quick drafts retryable',async t=>{
  const f=await setup(t)
  await assert.rejects(f.quickDraftSave('unknown',{text:'错误项目'}),{code:'INVALID'})
  await assert.rejects(f.quickDraftSave(f.a,{id:'../越界',text:'错误 ID'}),{code:'INVALID'})
  const saved=await f.quickDraftSave(f.a,{text:'待保存内容'})
  await assert.rejects(f.quickDraftSave(f.a,{...saved,text:'x'.repeat(8*1024*1024+1)}),{code:'LIMIT'})
  const publish=()=>f.quickDraftPublish(f.a,saved.id,saved.version,f.a,'','保留')
  const move=f.workspace.moveNoReplace
  f.workspace.moveNoReplace=async()=>{throw Object.assign(new Error('disk full'),{code:'ENOSPC'})}
  await assert.rejects(publish(),{code:'ENOSPC'})
  assert.deepEqual(await fs.readdir(f.root),[])
  assert.deepEqual(await f.quickDraftList(f.a),[saved])
  f.workspace.moveNoReplace=move
  assert.equal((await publish()).retained,false)
})
