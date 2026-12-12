// Shared navigation order never adds a page or modifies its stored content.
export const sharedPageGroup=page=>page?.group==='page'
 ?(page.placement==='footer'?'footer':'page'):null;

export function projectSharedPageOrder(pages,orders){
 if(!Array.isArray(pages)||!orders)return pages;
 const result=pages.slice();
 for(const group of ['page','footer']){
  if(!Array.isArray(orders[group]))continue;
  const rank=new Map(orders[group].map((id,index)=>[id,index]));
  const known=page=>sharedPageGroup(page)===group&&rank.has(page.id);
  const ordered=pages.filter(known).sort((a,b)=>rank.get(a.id)-rank.get(b.id));
  let index=0;
  pages.forEach((page,slot)=>{if(known(page))result[slot]=ordered[index++];});
 }
 return result;
}

export function adjacentSharedPageOrder(pages,orders,id,neighborId,direction){
 if(!Array.isArray(pages)||![-1,1].includes(direction)||id===neighborId)return null;
 const group=sharedPageGroup(pages.find(page=>page.id===id));
 if(!group)return null;
 const ordered=projectSharedPageOrder(pages,orders)
  .filter(page=>sharedPageGroup(page)===group).map(page=>page.id);
 if(new Set(ordered).size!==ordered.length)return null;
 const a=ordered.indexOf(id),b=a+direction;
 if(a<0||ordered[b]!==neighborId)return null;
 [ordered[a],ordered[b]]=[ordered[b],ordered[a]];
 return {group,ordered};
}
