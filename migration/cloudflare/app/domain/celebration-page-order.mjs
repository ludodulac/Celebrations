// Display order is separate from editorial content and page access.
export function orderCelebrationPages(pages,order){
 if(!Array.isArray(order)||!order.length)return pages;
 const rank=new Map(order.map((id,i)=>[id,i]));
 return [...pages].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
}
// The neighbor is part of the command: never move past a different page
// because another administrator changed the list since it was displayed.
export function adjacentCelebrationOrder(pages,previous,id,neighbor,direction){
 if(direction!==-1&&direction!==1)return null;
 const ids=orderCelebrationPages((pages||[]).filter(p=>p.group==='celebration'),previous).map(p=>p.id);
 if(new Set(ids).size!==ids.length)return null;
 const a=ids.indexOf(id),b=a+direction;
 if(a<0||b<0||b>=ids.length||ids[b]!==neighbor)return null;
 [ids[a],ids[b]]=[ids[b],ids[a]];
 return ids;
}
