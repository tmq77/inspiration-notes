// Windows portable delivery: one launcher with an embedded, seekable ZIP.
// Keep the Electron app and its userData identity identical to the installer.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {pipeline}=require('node:stream/promises')
const {ZipFile}=require('yazl')
const pkg=require('../../package.json')
const root=path.resolve(__dirname,'../..')

function listFiles(base,dir=''){
  const files=[]
  for(const entry of fs.readdirSync(path.join(base,dir),{withFileTypes:true})){
    const name=path.posix.join(dir,entry.name)
    if(entry.isDirectory())files.push(...listFiles(base,name))
    else if(entry.isFile()&&!/[\t\r\n\\:]/.test(name))files.push(name)
    else throw Error('不支持的程序文件类型或路径：'+name)
  }
  return files.sort()
}

async function manifest(base,version){
  const names=listFiles(base)
  for(const required of ['Inspiration Notes.exe','resources/app.asar']){
    if(!names.includes(required))throw Error('缺少程序文件：'+required)
  }
  if(new Set(names.map(n=>n.toLowerCase())).size!==names.length)throw Error('存在同名程序文件')
  const lines=['InspirationNotes/1',version]
  for(const name of names){
    const hash=createHash('sha256')
    let length=0
    for await(const chunk of fs.createReadStream(path.join(base,name))){
      hash.update(chunk)
      length+=chunk.length
    }
    lines.push([hash.digest('hex'),length,name].join('\t'))
  }
  return {names,text:lines.join('\n')+'\n'}
}

async function payload(base,work,version=pkg.version){
  const {names,text}=await manifest(base,version)
  const index=path.join(work,'release.manifest'),archive=path.join(work,'payload.zip')
  fs.writeFileSync(index,text)
  const zip=new ZipFile()
  zip.on('error',err=>zip.outputStream.destroy(err))
  const done=pipeline(zip.outputStream,fs.createWriteStream(archive))
  for(const name of names)zip.addFile(path.join(base,name),name)
  zip.end()
  await done
  return {index,archive}
}

function compile({index,archive},output){
  const framework=path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319')
  const icon=path.join(root,'build/icon.ico')
  const logo=path.join(path.dirname(index),'brand.png')
  const version=path.join(path.dirname(index),'Version.cs')
  const numeric=pkg.version.split(/[-+]/,1)[0]
  fs.writeFileSync(version,[
    'using System.Reflection;',
    '[assembly: AssemblyVersion('+JSON.stringify(numeric)+')]',
    '[assembly: AssemblyInformationalVersion('+JSON.stringify(pkg.version)+')]'
  ].join('\n'))
  fs.writeFileSync(logo,Buffer.from(require('../../src/brand-window.cjs').split(',')[1],'base64'))
  execFileSync(path.join(framework,'csc.exe'),[
    '/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    '/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/reference:System.IO.Compression.dll',
    '/win32icon:'+icon,'/win32manifest:'+path.join(__dirname,'launcher.manifest'),
    '/resource:'+logo+',logo','/resource:'+index+',index','/resource:'+archive+',payload',
    '/out:'+output,version,path.join(__dirname,'Launcher.cs'),path.join(__dirname,'ProgressWindow.cs')
  ],{stdio:'inherit',windowsHide:true})
}

async function main(){
  if(process.platform!=='win32')throw Error('免安装启动器需要在 Windows x64 上构建')
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'inspiration-pack-'))
  try{
    execFileSync(process.execPath,[require.resolve('electron-builder/cli.js'),'--win','--dir','--x64','--publish','never',
      '--config.directories.output='+work],{cwd:root,stdio:'inherit',windowsHide:true})
    const files=await payload(path.join(work,'win-unpacked'),work)
    const name='Inspiration-Notes-'+pkg.version+'-Windows-x64-Portable.exe'
    const dest=path.join(root,pkg.build.directories.output,name)
    compile(files,path.join(work,name))
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.copyFileSync(path.join(work,name),dest)
    console.log('免安装版已生成：'+dest)
  }finally{
    fs.rmSync(work,{recursive:true,force:true,maxRetries:3})
  }
}

module.exports={manifest,payload,compile}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
