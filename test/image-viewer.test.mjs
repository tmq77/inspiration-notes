import test from 'node:test'
import assert from 'node:assert/strict'
import {localRaster, fitImage, zoomAt, panImage, nextImage} from '../src/image-viewer-model.mjs'

test('view uses only base64 raster data provided by offline resolver',()=>{
  assert.equal(localRaster('data:image/png;base64,Zg=='),true)
  for(const input of ['https://host/a.png','file:///a.png','blob:foo','data:image/svg+xml;base64,Zg==','data:image/png;base64,foo;abc','','data:image/png;base64,'])assert.equal(localRaster(input),false,input)
})
test('fit keeps proportions and never upscales; panning is bounded',()=>{
  const frame={w:800,h:600},image={w:2000,h:1000}
  assert.equal(fitImage(frame,image),.4)
  assert.equal(fitImage(frame,{w:400,h:100}),1)
  assert.deepEqual(panImage(frame,image,{scale:1,x:3000,y:-3000}),{scale:1,x:600,y:-200})
  assert.deepEqual(zoomAt(frame,image,{scale:.4,x:0,y:0},1,{x:200,y:50}),{scale:1,x:-300,y:-75})
})
test('gallery preserves duplicate occurrence indices and clamps ends',()=>{
  assert.equal(nextImage(0,-1,3),0)
  assert.equal(nextImage(1,1,3),2)
  assert.equal(nextImage(2,1,3),2)
})
