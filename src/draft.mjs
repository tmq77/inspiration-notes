export class Draft {
  constructor({text,version}) { this.text=this.base=text; this.version=version; this.mode='visual';this.images=new Map() }
  get dirty() { return this.base!==this.text }
  edit(text) { this.text=text }
  setMode(mode) { this.mode=mode }
  saved(snapshot,version) { this.base=snapshot;this.version=version }
}
