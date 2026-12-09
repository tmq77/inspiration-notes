import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prepareExtract,sourceExtractRange} from '../src/extract-note-model.mjs'
test('rebases old image and heading targets from a deeply nested destination',()=>{
 const original='参见 [接口](./接口.md#验收)，下图：\n\n![接口](assets/白板.png)\n'
 const result=prepareExtract(original,{source:'研发行/周报.md',folder:'归档/专项'})
 assert.match(result.text,/\.\.\/\.\.\/%E7%A0%94%E5%8F%91%E8%A1%8C\/%E6%8E%A5%E5%8F%A3\.md#%E9%AA%8C%E6%94%B6/)
 assert.match(result.text,/\.\.\/\.\.\/%E7%A0%94%E5%8F%91%E8%A1%8C\/assets\/%E7%99%BD%E6%9D%BF.png/)
 assert.equal(result.images.length,1)
})
test('blocks unsupported moved references and anchor dependence without changing source',()=>{
 for(const text of ['正文[^foo]', '[a][named]\n\n[named]: ./x.md','<a id="section-123456"></a>\n\n# 标题','[到这里](#标题)\n\n# 标题','![危险](../../outside.png)'])
   assert.throws(()=>prepareExtract(text,{source:'dir/a.md',folder:'other'}))
})
test('source range takes complete rich blocks but does not split a code fence or inline link',()=>{
 const txt='写在前面 [完整](b.md)\n\n```js\nconst a=1\n```\n'
 assert.throws(()=>sourceExtractRange(txt,5,10))
 assert.throws(()=>sourceExtractRange(txt,24,30))
 assert.equal(sourceExtractRange(txt,0,txt.indexOf('\n')).text,'写在前面 [完整](b.md)')
 assert.equal(sourceExtractRange('这里有普通文字',2,5).text,'有普通')
})

test('writes a new note with source assets and heading targets, and never overwrites a collision',async t=>{
 const fs=await import('node:fs/promises')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const {Workspace}=await import('../src/workspace.cjs')
 const {parseNoteDestination}=await import('../src/note-navigation.mjs')
 const tmp=await fs.mkdtemp(join(tmpdir(),'extract-note-node-'))
 t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
 const root=join(tmp,'项目'),source='研发行/周报.md',folder='归档/专项'
 await fs.mkdir(join(root,'研发行','assets'),{recursive:true})
 await fs.mkdir(join(root,folder),{recursive:true})
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yWxoAAAAASUVORK5CYII=','base64')
 const old='参见 [接口](./接口.md#验收)\n\n![白板](assets/白板.png)\n'
 await fs.writeFile(join(root,source),old)
 await fs.writeFile(join(root,'研发行','接口.md'),'## 验收\n\n旧目录的正确标题。\n')
 await fs.writeFile(join(root,folder,'接口.md'),'## 验收\n\n这是另一个同名文件。\n')
 await fs.writeFile(join(root,'研发行','assets','白板.png'),png)
 const ws=new Workspace(join(tmp,'projects.json')),p=await ws.add(root)
 const planned=prepareExtract(old,{source,folder})
 const newFile=await ws.noteFromTemplate(p.id,folder,'联调',planned.text)
 const result=(await ws.read(p.id,newFile)).text
 const href=/\[接口\]\(([^)]+)\)/.exec(result)[1],image=/!\[白板\]\(([^)]+)\)/.exec(result)[1]
 const target=parseNoteDestination(newFile,href)
 assert.equal(target.heading,'验收')
 assert.match((await ws.read(p.id,target.file)).text,/旧目录的正确标题/)
 assert.equal(await ws.image(p.id,newFile,image),'data:image/png;base64,'+png.toString('base64'))
 await assert.rejects(ws.noteFromTemplate(p.id,folder,'联调','会覆盖'))
 assert.equal((await ws.read(p.id,newFile)).text,result)
 assert.equal((await ws.read(p.id,source)).text,old)
})
