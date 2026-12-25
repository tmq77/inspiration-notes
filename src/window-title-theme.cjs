const {release:systemRelease}=require('node:os')

const DWMWA_CAPTION_COLOR=35,DWMWA_TEXT_COLOR=36,DWMWA_COLOR_DEFAULT=0xffffffff
function titleColors(color){
  if(typeof color!=='string'||color.length!==7||!/^#[a-f\d]{6}$/i.test(color))return null
  const rgb=Number.parseInt(color.slice(1),16)
  const r=rgb>>>16,g=(rgb>>>8)&255,b=rgb&255
  const luminance=[r,g,b].map(value=>{
    const n=value/255
    return n<=.04045?n/12.92:((n+.055)/1.055)**2.4
  }).reduce((total,n,i)=>total+n*[.2126,.7152,.0722][i],0)
  // COLORREF is 0x00BBGGRR, not CSS RRGGBB.
  const caption=(b<<16)|(g<<8)|r
  const text=(luminance+.05)/.05>=1.05/(luminance+.05)?0:0xffffff
  return {caption,text}
}

// The Windows 11 DWM attributes update an existing native frame. No
// Electron overlay, window-region hit testing, or system setting is changed.
function loadDwm(){
  const dll=require('koffi').load('dwmapi.dll')
  const set=dll.func('int32_t __stdcall DwmSetWindowAttribute(uintptr_t, uint32_t, const void *, uint32_t)')
  return (window,attribute,color)=>{
    const handle=window.getNativeWindowHandle()
    const hwnd=handle.length===8?handle.readBigUInt64LE():handle.length===4?handle.readUInt32LE():0
    if(!hwnd)return false
    const value=Buffer.alloc(4)
    value.writeUInt32LE(color)
    return set(hwnd,attribute,value,value.length)===0
  }
}

function createWindowTitleTheme({getWindow,nativeTheme,platform=process.platform,release=systemRelease(),loadDwm:load=loadDwm,overlay=false,systemPalette}){
  const supported=overlay||platform==='win32'&&Number(/^10\.0\.(\d+)(?:\.|$)/.exec(release)?.[1])>=22000
  let applyNative,window,desired=null,applied=null,needsReset=false
  function write(attribute,color){
    try{return Boolean(applyNative?.(window,attribute,color))}catch{return false}
  }
  function reset(){
    if(!needsReset)return
    const bg=write(DWMWA_CAPTION_COLOR,DWMWA_COLOR_DEFAULT)
    const fg=write(DWMWA_TEXT_COLOR,DWMWA_COLOR_DEFAULT)
    needsReset=!(bg&&fg);applied=null
  }
  function refresh(){
    if(!supported)return false
    const current=getWindow()
    if(current!==window){window=current;applied=null;needsReset=false}
    if(!window||window.isDestroyed())return false
    const forced=nativeTheme.shouldUseHighContrastColors||nativeTheme.inForcedColorsMode
    if(overlay){
      const palette=forced?systemPalette?.():desired?.overlay
      if(!palette)return false
      const key=palette.color+palette.symbolColor
      if(applied===key)return true
      try{window.setTitleBarOverlay(palette);applied=key;return true}catch{return false}
    }
    if(forced){reset();return false}
    if(!desired)return false
    if(applied===desired.caption)return true
    if(applyNative===undefined){
      try{applyNative=load()}catch{applyNative=null}
    }
    if(!applyNative)return false
    if(!write(DWMWA_CAPTION_COLOR,desired.caption)){reset();return false}
    needsReset=true
    if(!write(DWMWA_TEXT_COLOR,desired.text)){reset();return false}
    applied=desired.caption
    return true
  }
  function set(color){
    const palette=titleColors(color)
    if(!supported||!palette)return false
    // The renderer paints one continuous caption, including modal backdrops.
    // Only the Windows glyphs sit on top of it. Forced colors use systemPalette.
    desired={...palette,overlay:{color:'#00000000',symbolColor:palette.text?'#ffffff':'#000000'}}
    return refresh()
  }
  return {set,refresh}
}

module.exports={titleColors,createWindowTitleTheme}
