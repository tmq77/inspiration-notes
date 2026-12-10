import test from 'node:test'
import assert from 'node:assert/strict'
import {imageDimensions,setLocalImageSource} from '../src/image-geometry.mjs'

const png=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,4,0,0,0,3,0])
const gif=Uint8Array.from([71,73,70,56,57,97,8,0,4,0])
const jpeg=Uint8Array.from([255,216,255,192,0,8,8,0,3,0,4,1])
const vp8x=Uint8Array.from([82,73,70,70,22,0,0,0,87,69,66,80,86,80,56,88,10,0,0,0,0,0,0,0,31,0,0,15,0,0])
test('reads only bounded headers from the four allowed raster formats',()=>{
  assert.deepEqual(imageDimensions(png),{width:1024,height:768})
  assert.deepEqual(imageDimensions(gif),{width:8,height:4})
  assert.deepEqual(imageDimensions(jpeg),{width:4,height:3})
  assert.deepEqual(imageDimensions(vp8x),{width:32,height:16})
  assert.equal(imageDimensions(png.slice(0,20)),null)
  assert.equal(imageDimensions(Uint8Array.of(1,2,3)),null)
})
test('sets intrinsic geometry before assigning pixels, without replacing the URL',()=>{
  const calls=[]
  const img={setAttribute:(key,value)=>calls.push([key,String(value)]),set src(value){calls.push(['src',value])}}
  const url='data:image/png;base64,'+Buffer.from(png).toString('base64')
  setLocalImageSource(img,url)
  assert.deepEqual(calls,[['width','1024'],['height','768'],['src',url]])
})

test('JPEG EXIF orientations 5–8 swap stored axes without decoding the bitmap',()=>{
  const raw=Buffer.from(jpeg)
  const exif=Buffer.alloc(36)
  exif.writeUInt16BE(0xffe1,0);exif.writeUInt16BE(34,2)
  exif.write('Exif',4);exif.write('II',10);exif.writeUInt16LE(42,12)
  exif.writeUInt32LE(8,14);exif.writeUInt16LE(1,18)
  exif.writeUInt16LE(274,20);exif.writeUInt16LE(3,22)
  exif.writeUInt32LE(1,24);exif.writeUInt16LE(6,28)
  assert.deepEqual(imageDimensions(Buffer.concat([raw.slice(0,2),exif,raw.slice(2)])),{width:3,height:4})
})
