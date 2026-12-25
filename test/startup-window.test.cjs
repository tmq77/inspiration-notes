const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {revealWorkspace}=require('../src/startup-window.cjs')

const channel='notes:workspace-painted'
function setup(timeout){
  const ipc=new EventEmitter(),win=new EventEmitter()
  let shows=0
  win.show=()=>shows++
  win.isDestroyed=()=>false
  win.isVisible=()=>shows>0
  revealWorkspace(win,ipc,event=>event.sender===win,timeout)
  return {win,ipc,shows:()=>shows,paint:()=>ipc.emit(channel,{sender:win})}
}
for(const order of ['paint','ready'])test('startup requires both signals, first '+order,()=>{
  const {win,ipc,shows,paint}=setup()
  ipc.emit(channel,{sender:{}})
  const ready=()=>win.emit('ready-to-show')
  if(order==='paint')paint();else ready()
  assert.equal(shows(),0)
  if(order==='paint')ready();else paint()
  assert.equal(shows(),1)
  assert.equal(ipc.listenerCount(channel),0)
  assert.equal(win.listenerCount('closed'),0)
  assert.equal(win.listenerCount('ready-to-show'),0)
})

test('a slow renderer times out once and closing before readiness cancels the reveal',async()=>{
  const pending=setup(5),closed=setup(5)
  closed.win.emit('closed')
  await new Promise(resolve=>setTimeout(resolve,20))
  for(const app of [pending,closed]){
    app.paint()
    app.win.emit('ready-to-show')
    assert.equal(app.ipc.listenerCount(channel),0)
  }
  assert.equal(closed.shows(),0)
  assert.equal(pending.shows(),1)
})
