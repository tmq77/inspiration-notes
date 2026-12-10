const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const test=require('node:test')
const {openPromise}=require('yauzl')
const {Workspace}=require('../src/workspace.cjs')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j41sAAAAASUVORK5CYII=','base64')
const fixture=async(t,source,files={})=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'note-share-'))
  t.after(()=>fs.rm(temp,{recursive:true,force:true}))
  const root=path.join(temp,'私密项目'),zip=path.join(temp,'分享.zip'),rel='笔记/周报.md'
  const write=async (file,bytes)=>{
    const absolute=path.join(root,file)
    await fs.mkdir(path.dirname(absolute),{recursive:true})
    await fs.writeFile(absolute,bytes)
  }
  await write(rel,source)
  for(const [file,content] of Object.entries(files))await write(file,content)
  const workspace=new Workspace(path.join(temp,'projects.json'))
  const {id}=await workspace.add(root)
  const {version}=await workspace.read(id,rel)
  const handlers={}
  const select={file:zip}
  require('../src/note-share.cjs').registerNoteShare((name,callback)=>handlers[name]=callback,{workspace,saveArchive:async()=>select.file})
  return {root,zip,rel,id,version,write,preview:()=>handlers.noteSharePreview(id,rel,version),commit:handlers.noteShareCommit,select}
}
async function unzip(file){
  const zip=await openPromise(file,{lazyEntries:true})
  const result=new Map()
  try{
    for await(const item of zip.eachEntry()){
      const stream=await zip.openReadStreamPromise(item)
      const chunks=[]
      for await(const chunk of stream)chunks.push(chunk)
      result.set(item.fileName,Buffer.concat(chunks))
    }
  }finally{zip.close()}
  return result
}

test('single-note transfer includes only referenced pixels and preserves source, title, alt and CRLF',async t=>{
  const source='\uFEFF# 周报\r\n![封面|0.55](<../照片/一 张.png> "说明")\r\n![重复][封面]\r\n\r\n[封面]: <../照片/一 张.png> "另一个标题"\r\n\r\n[资料](../资料.md#章节)\r\n[本页](#周报)\r\n\x60\x60\x60md\r\n![例子](../照片/未分享.png)\r\n\x60\x60\x60\r\n'
  const f=await fixture(t,source,{'照片/一 张.png':png,'照片/未分享.png':png,'资料.md':'私密内容','.inspiration/project.json':'不分享'})
  const preview=await f.preview()
  assert.deepEqual([preview.filename,preview.imageCount,preview.omittedLinks,preview.omittedImages],['周报.zip',1,1,0])
  await f.commit(preview.token)
  const archive=await unzip(f.zip)
  assert.equal(archive.size,2)
  const image=[...archive.keys()].find(name=>/^assets\/img-[a-f0-9]{64}\.png$/.test(name))
  assert.ok(image)
  assert.deepEqual(archive.get(image),png)
  assert.deepEqual(archive.get('周报.md'),Buffer.from(source.replaceAll('<../照片/一 张.png>','./'+image)))
  assert.deepEqual(await fs.readFile(path.join(f.root,f.rel)),Buffer.from(source))
})

test('unreadable, private and non-image destinations are omitted without copying anything',async t=>{
  const f=await fixture(t,'![缺](../缺.png)\n![假](../假.png)\n![私密](../.inspiration/private.png)\n![外部](https://example.org/a.png)\n[跨文件](../未带.md)\n[网页](https://example.org)\n',{'假.png':'不是图片','.inspiration/private.png':png,'未带.md':'不带'})
  const info=await f.preview()
  assert.deepEqual([info.imageCount,info.omittedLinks,info.omittedImages],[0,1,4])
  await f.commit(info.token)
  assert.deepEqual([...(await unzip(f.zip)).keys()],['周报.md'])
})

test('a destination already in use cannot be overwritten',async t=>{
  const f=await fixture(t,'# 原始内容')
  const info=await f.preview()
  await fs.writeFile(f.zip,'untouched')
  await assert.rejects(f.commit(info.token),{code:'EXISTS'})
  assert.equal(await fs.readFile(f.zip,'utf8'),'untouched')
})

test('export refuses a stale saved note or changed image rather than sharing unreviewed content',async t=>{
  const f=await fixture(t,'![原](../原.png)\n',{'原.png':png})
  const info=await f.preview()
  await f.write('原.png','changed')
  await assert.rejects(f.commit(info.token),{code:'CONFLICT'})
  await assert.rejects(fs.stat(f.zip),{code:'ENOENT'})
  await f.write(f.rel,'# 已改变')
  await assert.rejects(f.preview(),{code:'CONFLICT'})
})

test('cancel does not write a file and consumes the preview token',async t=>{
  const f=await fixture(t,'# 原始内容')
  const info=await f.preview()
  f.select.file=null
  assert.equal(await f.commit(info.token),null)
  await assert.rejects(f.commit(info.token),{code:'INVALID'})
  await assert.rejects(fs.stat(f.zip),{code:'ENOENT'})
})

test('symbolic links to outside the project and hidden note names cannot export',async t=>{
  const f=await fixture(t,'![外部](../外部.png)\n')
  const outside=path.join(path.dirname(f.root),'outside.png')
  await fs.writeFile(outside,png)
  try{await fs.symlink(outside,path.join(f.root,'外部.png'),'file')}
  catch(e){if(process.platform==='win32'&&e.code==='EPERM')return t.skip('Windows symlink privilege unavailable');throw e}
  const info=await f.preview()
  assert.deepEqual([info.imageCount,info.omittedImages],[0,1])
})

test('links in metadata or formulas do not export hidden images and fences do not confuse formula detection',async t=>{
  const a=Buffer.concat([png,Buffer.from([1])]), b=Buffer.concat([png,Buffer.from([2])])
  const source='---\nlabel: "![yaml](../隐私.png)"\n---\n\n~~~\n$$\n~~~\n\n![visible](../可见.png)\n\n$$\n![formula](../隐私.png)\n$$\n\n$![formula](../隐私.png)$\n'
  const f=await fixture(t,source,{'隐私.png':a,'可见.png':b})
  const info=await f.preview()
  assert.equal(info.imageCount,1)
  await f.commit(info.token)
  const content=await unzip(f.zip)
  const [name,bytes]=[...content].find(([key])=>key.startsWith('assets/'))
  assert.deepEqual(bytes,b)
  assert.equal(content.get('周报.md').toString(),source.replace('../可见.png','./'+name))
})

test('explicit self links are rebased but other local links are only warned',async t=>{
  const f=await fixture(t,'[self](../笔记/周报.md#重复-1)\n[other](../资料.md#重复-1)\n',{'资料.md':'private'})
  const info=await f.preview()
  assert.equal(info.omittedLinks,1)
  await f.commit(info.token)
  const zip=await unzip(f.zip)
  assert.equal(zip.get('周报.md').toString(),'[self](#%E9%87%8D%E5%A4%8D-1)\n[other](../资料.md#重复-1)\n')
})

test('source ZIP preserves annotations and literal code; it is not a rendered export',async t=>{
  const source='---\ntitle: 草稿\n---\n\n正文[^one]。<!-- 示例内部备注 -->\n\n`<!-- 文档示例 -->`\n\n[^one]: 可见脚注。\n'
  const f=await fixture(t,source)
  const preview=await f.preview()
  await f.commit(preview.token)
  assert.deepEqual((await unzip(f.zip)).get('周报.md'),Buffer.from(source))
})
