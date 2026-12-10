import test from 'node:test'
import assert from 'node:assert/strict'
import {createPreviewImageCache} from '../src/preview-image-cache.mjs'

const deferred=()=>{
  let resolve,reject
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no})
  return {promise,resolve,reject}
}
const raster=(version,data='data:image/png;base64,'+version)=>({version,data})

test('repeated paints probe metadata without retrieving unchanged image bytes again',async()=>{
  let probes=0,reads=0
  const cache=createPreviewImageCache({load:async(p,n,r,known)=>{
    probes++
    if(known==='A')return {version:'A'}
    reads++;return raster('A')
  }})
  for(let i=0;i<4;i++)assert.equal(await cache.resolve('p','a.md','image.png'),raster('A').data)
  assert.deepEqual([probes,reads],[4,1])
})

test('coalesces concurrent resolves and refresh supersedes an older completion',async()=>{
  const a=deferred(),b=deferred(),seen=[]
  const cache=createPreviewImageCache({load:(...args)=>{seen.push(args);return seen.length===1?a.promise:b.promise}})
  const old=cache.resolve('p','a.md','i')
  const same=cache.resolve('p','a.md','i')
  const latest=cache.resolve('p','a.md','i',{refresh:true})
  await Promise.resolve()
  assert.equal(seen.length,2)
  b.resolve(raster('newest'))
  assert.equal(await latest,raster('newest').data)
  a.resolve(raster('older'))
  assert.equal(await old,raster('newest').data)
  assert.equal(await same,raster('newest').data)
})

test('cached assets cannot leak to another project or another note path',async()=>{
  const seen=[]
  const cache=createPreviewImageCache({load:async(p,n,r,k)=>{
    seen.push(k);return raster([p,n,r].join('.'))
  }})
  for(const tuple of [['A','a.md','img'],['B','a.md','img'],['A','dir/a.md','img']]){
    assert.equal(await cache.resolve(...tuple),raster(tuple.join('.')).data)
  }
  assert.deepEqual(seen,[null,null,null])
})

test('does not reuse removed images and evicts least-recent assets by byte budget',async()=>{
  const keys=[]
  let missing=false
  const cache=createPreviewImageCache({maxBytes:108,load:async(p,n,ref,known)=>{
    keys.push([ref,known])
    if(missing)throw Error('removed')
    return known?{version:known}:raster(ref)
  }})
  await cache.resolve('p','n.md','a')
  await cache.resolve('p','n.md','b')
  await cache.resolve('p','n.md','c') // 22 characters x 2 bytes each, only 2 fit
  await cache.resolve('p','n.md','a')
  missing=true
  assert.equal(await cache.resolve('p','n.md','a'),'')
  missing=false
  await cache.resolve('p','n.md','a')
  assert.deepEqual(keys,[['a',null],['b',null],['c',null],['a',null],['a','a'],['a',null]])
})

test('a superseded failing request cannot remove newer bytes',async()=>{
  const old=deferred(),latest=deferred(),seen=[]
  const cache=createPreviewImageCache({load:(p,n,r,known)=>{
    seen.push(known)
    return seen.length===1?old.promise:seen.length===2?latest.promise:Promise.resolve({version:'fresh'})
  }})
  const first=cache.resolve('p','a.md','a.png')
  const next=cache.resolve('p','a.md','a.png',{refresh:true})
  latest.resolve(raster('fresh'))
  assert.equal(await next,raster('fresh').data)
  old.reject(Error('old file is gone'))
  assert.equal(await first,raster('fresh').data)
  assert.equal(await cache.resolve('p','a.md','a.png'),raster('fresh').data)
  assert.deepEqual(seen,[null,null,'fresh'])
})
