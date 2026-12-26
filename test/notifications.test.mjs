import test from 'node:test'
import assert from 'node:assert/strict'
import {createNotifications} from '../src/notifications.mjs'

function fixture(t){
  t.mock.timers.enable({apis:['setTimeout']})
  const toast={dataset:{},hidden:true,replaceChildren(icon,text){this.icon=icon;this.text=text}}
  const status={dataset:{}}
  return {toast,status,...createNotifications({toast,status,icon:name=>name})}
}

test('a new message replaces the last one without inheriting its timer or success mark',t=>{
  const {toast,notice}=fixture(t)
  notice('已复制。','success')
  assert.equal(toast.icon,'check')
  t.mock.timers.tick(1600)
  notice('写入失败。','error')
  t.mock.timers.tick(2800)
  assert.equal(toast.hidden,false)
  assert.equal(toast.dataset.kind,'error')
  assert.equal(toast.text,'写入失败。')
  t.mock.timers.tick(5000)
  assert.equal(toast.hidden,true)
  notice('先选择一段文字。')
  assert.equal(toast.dataset.kind,'info')
})

test('successful retry uses the status alone and changing documents cancels transient feedback',t=>{
  const {toast,status,notice,confirmSave,clearNotice}=fixture(t)
  notice('无法保存。','error')
  confirmSave()
  assert.equal(toast.hidden,true)
  assert.equal(status.dataset.confirmed,'true')
  t.mock.timers.tick(2500)
  assert.equal(status.dataset.confirmed,undefined)
  confirmSave()
  clearNotice()
  assert.equal(status.dataset.confirmed,undefined)
  notice('已复制。','success')
  t.mock.timers.tick(3000)
  assert.equal(toast.hidden,true)
})
