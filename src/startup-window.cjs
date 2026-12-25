// Electron can paint a blank frame before the renderer restores the last document.
// Accept only the current top-level workspace, and never strand a slow project offscreen.
function revealWorkspace(win,ipc,authorized,timeout=4500){
  const channel='notes:workspace-painted'
  let painted=false,ready=false
  const fallback=setTimeout(show,timeout)
  function clean(){
    clearTimeout(fallback)
    win.removeListener('ready-to-show',onReady)
    win.removeListener('closed',clean)
    ipc.removeListener(channel,onPaint)
  }
  function show(){
    clean()
    if(!win.isDestroyed()&&!win.isVisible())win.show()
  }
  function onPaint(event){
    if(!authorized(event))return
    painted=true
    if(ready)show()
  }
  function onReady(){
    ready=true
    if(painted)show()
  }
  win.once('closed',clean)
  win.once('ready-to-show',onReady)
  ipc.on(channel,onPaint)
}
module.exports={revealWorkspace}
