import {countWords} from './word-stats.mjs'
self.onmessage=({data:{id,text,plain}})=>{
  try{self.postMessage({id,result:countWords(text,{plain})})}
  catch{self.postMessage({id,result:null})}
}
