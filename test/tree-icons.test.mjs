import test from 'node:test'
import assert from 'node:assert/strict'
import {icon} from '../src/icons.mjs'

test('tree icons render distinct decorative folder and Markdown layers',()=>{
  const previous=globalThis.document
  globalThis.document={createElementNS(ns,tag){return {tag,ns,attributes:{},children:[],
    setAttribute(key,value){this.attributes[key]=String(value)},append(...children){this.children.push(...children)}}}}
  try{
    const names=['tree-folder','tree-folder-open','tree-markdown']
    const icons=names.map(name=>icon(name,'file-icon'))
    for(const [i,svg] of icons.entries()){
      assert.equal(svg.attributes['aria-hidden'],'true')
      assert.equal(svg.attributes.focusable,'false')
      assert.equal(svg.attributes['data-tree-icon'],names[i])
      assert.equal(svg.children.length,3)
      assert.ok(svg.children.every(p=>p.attributes.d&&p.attributes.d!=='undefined'))
    }
    assert.notDeepEqual(icons[0].children.map(p=>p.attributes.d),icons[1].children.map(p=>p.attributes.d))
    assert.notDeepEqual(icons[1].children.map(p=>p.attributes.d),icons[2].children.map(p=>p.attributes.d))
    const layers=svg=>svg.children.map(p=>p.attributes['data-icon-layer'])
    assert.deepEqual(layers(icons[0]),['folder-back','folder-front','folder-rim'])
    assert.deepEqual(layers(icons[1]),['folder-back','folder-pocket','folder-rim'])
    assert.deepEqual(layers(icons[2]),['paper','paper-fold','paper-rule'])
    assert.equal(icon('folder').children.length,1)
  }finally{globalThis.document=previous}
})
