// A draft owns one revision chain. An acknowledgement only covers the
// snapshot it actually wrote, even when the user types or undoes meanwhile.
export class QuickDraftSession{
  #save
  #id
  #pending=null
  constructor(save,record=null){
    this.#save=save
    this.#id=record?.id??crypto.randomUUID()
    this.record=record
    this.text=record?.text??''
  }
  get dirty(){return this.record?this.text!==this.record.text:Boolean(this.text.trim())}
  get writing(){return this.#pending!==null}
  edit(text){this.text=text}
  async #drain(){
    while(this.dirty){
      this.record=await this.#save({id:this.#id,version:this.record?.version??null,text:this.text})
    }
  }
  flush(){
    if(!this.#pending&&this.dirty){
      this.#pending=this.#drain().finally(()=>{this.#pending=null})
    }
    return this.#pending??Promise.resolve()
  }
}

export function suggestNoteName(text){
  const first=text.match(/\S[^\r\n]{0,180}/u)?.[0]??''
  const clean=first.trim().replace(/^#{1,6}\s+/,'').replace(/\.md$/i,'')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim().replace(/^\.+/,'')
  const name=Array.from(clean).slice(0,36).join('').replace(/[. ]+$/,'')
  return !name||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)?'随手记':name
}
