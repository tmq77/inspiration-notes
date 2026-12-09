const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {Workspace}=require('../src/workspace.cjs')

async function fixture(t, options) {
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-relocate-'))
 t.after(()=>fs.rm(temp,{recursive:true,force:true}))
 const root=path.join(temp,'workspace')
 await fs.mkdir(root)
 for(const d of ['日记','归档','日记/子目录'])await fs.mkdir(path.join(root,d))
 const ws=new Workspace(path.join(temp,'projects.json'),options)
 const {id}=await ws.add(root)
 return {root,ws,id}
}

test('renames and moves a Markdown file without rewriting its bytes',async t=>{
 const {root,ws,id}=await fixture(t)
 const content=Buffer.from('\ufeff# 今天\r\n\r\n![图](图片.png)\r\n')
 await fs.writeFile(path.join(root,'日记','今天.md'),content)
 await fs.writeFile(path.join(root,'日记','图片.png'),Buffer.from([137,80,78,71,13,10,26,10]))
 const image=await ws.image(id,'日记/今天.md','图片.png')
 assert.equal(await ws.relocate(id,'日记/今天.md','file','日记','周末'),'日记/周末.md')
 assert.deepEqual(await fs.readFile(path.join(root,'日记','周末.md')),content)
 assert.equal(await ws.image(id,'日记/周末.md','图片.png'),image)
 assert.equal(await ws.relocate(id,'日记/周末.md','file','归档','周末.md'),'归档/周末.md')
 assert.deepEqual(await fs.readFile(path.join(root,'归档','周末.md')),content)
 await assert.rejects(fs.stat(path.join(root,'日记','今天.md')),{code:'ENOENT'})
 await assert.rejects(fs.stat(path.join(root,'日记','周末.md')),{code:'ENOENT'})
})

test('relocates a folder with descendants without replacing an empty destination',async t=>{
 const {root,ws,id}=await fixture(t)
 await fs.writeFile(path.join(root,'日记','子目录','笔记.md'),'keep')
 await fs.mkdir(path.join(root,'归档','日记'))
 await assert.rejects(ws.relocate(id,'日记','dir','归档','日记'),{code:'EEXIST'})
 assert.equal(await ws.relocate(id,'日记','dir','归档','旧日记'),'归档/旧日记')
 assert.equal(await fs.readFile(path.join(root,'归档','旧日记','子目录','笔记.md'),'utf8'),'keep')
 assert.equal(await ws.relocate(id,'归档/旧日记','dir','归档','随笔'),'归档/随笔')
 assert.equal(await fs.readFile(path.join(root,'归档','随笔','子目录','笔记.md'),'utf8'),'keep')
 assert((await fs.stat(path.join(root,'归档','日记'))).isDirectory())
})

test('retains both files even if an outside writer creates the destination at commit time',async t=>{
 const {noReplace}=require('../src/no-replace.cjs')
 const {root,ws,id}=await fixture(t,{move:async(src,dst)=>{
   await fs.writeFile(dst,'outside',{flag:'wx'})
   await noReplace(src,dst)
 }})
 await fs.writeFile(path.join(root,'日记','draft.md'),'source')
 await assert.rejects(ws.relocate(id,'日记/draft.md','file','归档','draft.md'),{code:'EEXIST'})
 assert.equal(await fs.readFile(path.join(root,'日记','draft.md'),'utf8'),'source')
 assert.equal(await fs.readFile(path.join(root,'归档','draft.md'),'utf8'),'outside')
})

test('does not accept escape paths, root moves, case-only renames, or a folder into its descendant',async t=>{
 const {root,ws,id}=await fixture(t)
 await fs.writeFile(path.join(root,'日记','draft.md'),'source')
 for(const args of [
   ['日记','dir','日记/子目录','日记'],['','dir','归档','项目'],['日记/draft.md','file','../','x'],
   ['日记/draft.md','file','日记','DRAFT.md'],['日记/draft.md','file','归档','CON'],['日记','file','归档','日记'],
   ['日记/draft.md','file','归档','.hidden.md']]){
   await assert.rejects(ws.relocate(id,...args),{code:'INVALID'})
 }
 assert.equal(await fs.readFile(path.join(root,'日记','draft.md'),'utf8'),'source')
})
