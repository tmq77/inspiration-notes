const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {Workspace}=require('../src/workspace.cjs')
const {registerNavigationActions}=require('../src/reveal.cjs')

async function project(t){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-index-'))
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
  const root=path.join(tmp,'生活'),other=path.join(tmp,'另一个项目')
  const ws=new Workspace(path.join(tmp,'settings.json'))
  await fs.mkdir(path.join(root,'素材'),{recursive:true})
  await fs.mkdir(other)
  const {id}=await ws.add(root)
  const write=(name,text)=>fs.writeFile(path.join(root,name),text)
  await write('素材/第一篇.md','头一行\r\n风里有一颗星星 ✨ [A+B]。\r\n星星。')
  await write('第二篇.md','星星与月亮')
  await write('草稿.txt','星星')
  await write('.隐藏.md','星星')
  await fs.writeFile(path.join(other,'其他.md'),'不在当前项目的星星')
  await fs.symlink(other,path.join(root,'跳转'),'junction')
  const actions={}
  registerNavigationActions((key,fn)=>{actions[key]=fn},{workspace:ws})
  return {tmp,root,other,id,ws,write,...actions}
}

test('incremental listings reuse directories, detect external changes, never leak a mutable snapshot',async t=>{
  const {id,ws,root,notePaths,write}=await project(t)
  const open=t.mock.method(fs,'opendir')
  const first=await notePaths(id)
  assert.equal(first.paths.length,2)
  assert.equal(first.truncated,false)
  first.paths.length=0
  const reads=open.mock.callCount()
  assert.ok(reads>0)
  assert.equal((await notePaths(id)).paths.length,2)
  assert.equal(open.mock.callCount(),reads)
  await write('素材/刚创建.md','新内容')
  assert.ok((await notePaths(id)).paths.includes('素材/刚创建.md'))
  assert.equal(open.mock.callCount(),reads+1,'only the changed folder was re-enumerated')
  await fs.rename(path.join(root,'素材'),path.join(root,'新目录'))
  assert.ok((await notePaths(id)).paths.includes('新目录/刚创建.md'))
  const short=await ws.notePaths(id,{maxNotes:1})
  assert.equal(short.truncated,true)
  assert.equal(short.paths.length,1)
  assert.equal((await notePaths(id)).paths.length,3)
  await assert.rejects(notePaths('not-a-project'),{code:'INVALID'})
})

test('path limits admit 6,001 visible notes and still bound a partial inventory',async t=>{
  const {ws,id}=await project(t)
  t.mock.method(fs,'opendir',async()=>({
    async *[Symbol.asyncIterator](){
      for(let i=0;i<6001;i++)yield {name:'日记'+i+'.md',isSymbolicLink:()=>false,isFile:()=>true,isDirectory:()=>false}
    }
  }))
  const all=await ws.notePaths(id)
  assert.equal(all.paths.length,6001)
  assert.equal(all.truncated,false)
  assert.equal(all.paths.at(-1),'日记6000.md')
  assert.deepEqual(await ws.notePaths(id,{maxEntries:2}),{paths:['日记0.md','日记1.md'],truncated:true})
})

test('search is project scoped, handles literal text and skips malformed content',async t=>{
  const {searchNotes,write,id,ws,other}=await project(t)
  await write('损坏.md',Buffer.from([0xff,0xff]))
  const result=await searchNotes(id,'星星')
  assert.equal(result.total,2)
  assert.equal(result.skipped,1)
  assert.equal(result.scanned,2)
  const found=result.items.find(row=>row.rel==='素材/第一篇.md')
  assert.equal(found.line,2)
  assert.equal(found.snippet.slice(found.from,found.to),'星星')
  assert.equal((await searchNotes(id,'[a+b]')).total,1)
  assert.equal((await searchNotes(id,'.*')).total,0)
  assert.equal((await searchNotes(id,'星星',['第二篇.md'])).total,1)
  const b=await ws.add(other)
  assert.equal((await searchNotes(b.id,'星星')).total,1)
  await assert.rejects(searchNotes('invalid','星星'),{code:'INVALID'})
  for(const q of ['',null,{},'x'.repeat(181),'  ','a\nb'])await assert.rejects(searchNotes(id,q),{code:'INVALID'})
})

test('repeating a search reuses unchanged content, refreshes one changed note and excludes removed files',async t=>{
  const {searchNotes,write,id,ws,root}=await project(t)
  const reads=t.mock.method(ws,'read')
  assert.equal((await searchNotes(id,'星星')).total,2)
  const once=reads.mock.callCount()
  assert.equal(once,2)
  assert.equal((await searchNotes(id,'月亮')).total,1)
  assert.equal(reads.mock.callCount(),once)
  await write('第二篇.md','河流与月亮')
  assert.equal((await searchNotes(id,'星星')).total,1)
  assert.equal(reads.mock.callCount(),once+1)
  await fs.unlink(path.join(root,'素材/第一篇.md'))
  assert.equal((await searchNotes(id,'星星')).total,0)
  await write('第三篇.md','星星')
  assert.equal((await searchNotes(id,'星星')).items[0].rel,'第三篇.md')
})

test('directory and content caches are periodically rechecked even with unchanged metadata',async t=>{
  const {id,searchNotes,ws}=await project(t)
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const opens=t.mock.method(fs,'opendir')
  const reads=t.mock.method(ws,'read')
  await searchNotes(id,'星星')
  const folders=opens.mock.callCount()
  assert.equal(reads.mock.callCount(),2)
  now+=30001
  await searchNotes(id,'月亮')
  assert.equal(opens.mock.callCount(),folders*2)
  assert.equal(reads.mock.callCount(),2)
  now+=30000
  await searchNotes(id,'月亮')
  assert.equal(reads.mock.callCount(),4)
})

test('closing search cancels the in-flight scan and does not cancel a later search',async t=>{
  const {id,searchNotes,cancelSearch,ws}=await project(t)
  const original=ws.read.bind(ws)
  let enter,release
  const started=new Promise(resolve=>{enter=resolve}),gate=new Promise(resolve=>{release=resolve})
  ws.read=async(...args)=>{enter();await gate;return original(...args)}
  const pending=searchNotes(id,'星星')
  await started
  cancelSearch()
  release()
  await assert.rejects(pending,{name:'AbortError'})
  assert.equal((await searchNotes(id,'第一行')).total,0)
})

test('drafts replace saved results, count once, and keep the list and excerpt bounded',async()=>{
  const {mergeDraftResults}=await import('../src/project-match.mjs')
  const disk={items:[{rel:'别的.md'}],total:1,scanned:2,skipped:1,truncated:false}
  const drafts=[{rel:'手记.md',draft:{text:'第一行\n'+'哇'.repeat(250)+'KiWi'+'啊'.repeat(400)}},{rel:'未命中.md',draft:{text:'空白'}}]
  const result=mergeDraftResults(disk,drafts,'kiwi')
  assert.equal(result.total,2)
  assert.equal(result.scanned,4)
  assert.equal(result.items[0].draft,true)
  assert.equal(result.items[0].line,2)
  const {snippet,from,to}=result.items[0]
  assert.equal(snippet.slice(from,to),'KiWi')
  assert.ok(snippet.length<160)
  assert.equal(disk.items.length,1)
  const many=Array.from({length:100},(_,i)=>({...drafts[0],rel:i+'.md'}))
  assert.equal(mergeDraftResults(disk,many,'kiwi').items.length,80)
})

test('a scan budget reports incomplete results, and a disabled cache always reads fresh text',async t=>{
  const {ProjectSearch}=require('../src/project-search.cjs')
  const {id,ws}=await project(t)
  const reads=t.mock.method(ws,'read')
  const limited=new ProjectSearch(ws,{scanBytes:1})
  const empty=await limited.search(id,'星星')
  assert.equal(empty.truncated,true)
  assert.equal(empty.scanned,0)
  assert.equal(reads.mock.callCount(),0)
  const fresh=new ProjectSearch(ws,{cacheBytes:0})
  for(let i=0;i<2;i++)assert.equal((await fresh.search(id,'星星')).total,2)
  assert.equal(reads.mock.callCount(),4)
  for(const bad of [null,'file.md',[{}],['x'.repeat(4097)]]){
    await assert.rejects(fresh.search(id,'星星',bad),{code:'INVALID'})
  }
})

test('search counts all matching files but only returns the first 80 in stable order',async t=>{
  const {id,write,searchNotes}=await project(t)
  await Promise.all(Array.from({length:99},(_,i)=>write('记录'+(i+1)+'.md','开头\n星海 星海')))
  const result=await searchNotes(id,'星海')
  assert.equal(result.total,99)
  assert.equal(result.items.length,80)
  assert.equal(result.items.at(-1).rel,'记录80.md')
  assert.equal(result.items.at(-1).line,2)
  assert.equal(result.truncated,false)
})
