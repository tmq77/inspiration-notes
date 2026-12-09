import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp,readFile,writeFile,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureFont, fontAssets } from '../scripts/prepare-fonts.mjs'
const bytes=Buffer.from('precisely the expected binary bytes')
const file={name:'font.ttf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),url:'https://example.test/font.ttf'}
test('build keeps the known hashes and static upstream file names pinned',()=>{
 assert.deepEqual(fontAssets.map(x=>x.name),['LXGW975YuanSC-400W.ttf','SourceHanSerifCN-Regular.otf'])
 for(const f of fontAssets){assert.match(f.sha256,/^[a-f0-9]{64}$/);assert.ok(f.size<20_000_000)}
})
test('asset setup uses a valid cache offline and replaces a corrupt file only after verification',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'font-build-'));t.after(()=>rm(dir,{recursive:true,force:true}))
 const dst=join(dir,file.name)
 const fetch=async()=>new Response(bytes)
 assert.equal(await ensureFont(dir,file,fetch),'downloaded')
 assert.deepEqual(await readFile(dst),bytes)
 assert.equal(await ensureFont(dir,file,()=>assert.fail('network used for valid cached file')),'cached')
 await writeFile(dst,'corrupt')
 await assert.rejects(()=>ensureFont(dir,file,async()=>new Response(Buffer.alloc(bytes.length))),/SHA-256/)
 assert.equal(await readFile(dst,'utf8'),'corrupt')
 await assert.rejects(()=>ensureFont(dir,file,async()=>new Response(Buffer.alloc(bytes.length+1))),/大小/)
 assert.equal(await ensureFont(dir,file,fetch),'downloaded')
 assert.deepEqual(await readFile(dst),bytes)
})
