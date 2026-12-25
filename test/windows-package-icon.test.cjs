const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const pkg=require('../package.json')

test('Windows executable embeds the project icon without requiring signing',()=>{
  assert.equal(pkg.build.win.icon,'build/icon.ico')
  assert.notEqual(pkg.build.win.signAndEditExecutable,false)
  assert.equal(pkg.build.win.signExecutable,false)
  const data=fs.readFileSync(path.join(__dirname,'../build/icon.ico'))
  assert.equal(data.readUInt16LE(0),0)
  assert.equal(data.readUInt16LE(2),1)
  const sizes=[]
  for(let i=0;i<data.readUInt16LE(4);i++){
    const offset=6+i*16
    const size=data[offset]||256
    assert.equal(data[offset+1]||256,size)
    assert.equal(data.readUInt16LE(offset+6),32)
    const bytes=data.readUInt32LE(offset+8)
    const start=data.readUInt32LE(offset+12)
    assert.ok(start+bytes<=data.length)
    assert.equal(data.subarray(start,start+8).toString('hex'),'89504e470d0a1a0a')
    assert.equal(data.readUInt32BE(start+16),size)
    assert.equal(data.readUInt32BE(start+20),size)
    if(size===128){
      const png=require('../src/brand-window.cjs')
      assert.equal(png,'data:image/png;base64,'+data.subarray(start,start+bytes).toString('base64'))
    }
    sizes.push(size)
  }
  assert.deepEqual(sizes,[16,20,24,32,40,48,64,128,256])
})
