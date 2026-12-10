export function allowOnboarding({projects,launched}){
  return projects.length===0&&!launched
}

export function compareMarkdownLines(saved,edited){
  const a=saved.split('\n'),b=edited.split('\n')
  const disk=Array(a.length).fill(true),mine=Array(b.length).fill(true)
  let start=0,ae=a.length,be=b.length
  while(start<ae&&start<be&&a[start]===b[start])disk[start]=mine[start++]=false
  while(ae>start&&be>start&&a[ae-1]===b[be-1])disk[--ae]=mine[--be]=false
  const n=ae-start,m=be-start
  if(!n||!m||n*m>120000)return {disk,mine}
  const cols=m+1,dp=new Uint16Array((n+1)*cols)
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--){
    const k=i*cols+j
    dp[k]=a[start+i]===b[start+j]?dp[k+cols+1]+1:Math.max(dp[k+cols],dp[k+1])
  }
  for(let i=0,j=0;i<n&&j<m;){
    const k=i*cols+j
    if(a[start+i]===b[start+j])disk[start+i++]=mine[start+j++]=false
    else if(dp[k+cols]>=dp[k+1])i++
    else j++
  }
  return {disk,mine}
}
