// Detour around squares where a defender can contest the approach.
// Reserve distinct rear squares, then refresh the final steps each Cycle.
export const orbitSource = `
const steps = {UP:-16, LEFT:-1, DOWN:16, RIGHT:1}
const square = p => 16*p.y+p.x
const margin = (i,b) => Math.min(i%16-b.minX,b.maxX-i%16,(i>>4)-b.minY,b.maxY-(i>>4))
const directions = Object.values(steps)
export default {
  selectActivations({board,mySoldiers,enemySoldiers,activationCount,roundNumber}) {
    const box=board.bounds, last=roundNumber===4
    const solid={}, reach={}, prize={}
    for (const p of board.terrainStones) solid[square(p)]=true
    for (const s of board.soldiers) if (s.position) solid[square(s.position)]=true
    for (const e of enemySoldiers) if (e.status==="ACTIVE") {
      const k=square(e.position)
      for (const d of directions) reach[k+d]=true
      const rear=k-steps[e.facing]
      prize[rear]=(prize[rear] || 0)+1
    }
    const bids=[]
    for (const s of mySoldiers) if (s.status==="ACTIVE") {
      const start=square(s.position), rim=margin(start,box)===0
      const prior=steps[s.lastSuccessfulMoveDirection]
      const queue=[start], via={[start]:start}, length={[start]:0}
      const bid=(goal,score)=>{
        const path=[]
        for(let i=goal;i!==start;i=via[i]) path.unshift(i)
        bids.push({score:score+(rim?(last?176:56):0),goal,
          order:{soldierId:s.id,objective:{path,box,last}}})
      }
      // A Push is an alternative to an approach, including on a crowded board.
      let push=0
      for(const e of enemySoldiers) if(e.status==="ACTIVE"){
        const d=square(e.position)-start
        if(!directions.includes(d) || d===-prior || Math.abs(steps[e.facing])===Math.abs(d)) continue
        if(!solid[start+2*d]) push=margin(start+2*d,box)<0 ? 430 : Math.max(push,148)
      }
      bid(start,push || (reach[start]?-80:0))
      for(let i=0;i<queue.length;i++){
        const k=queue[i]
        if(length[k]>=12) continue
        for(const d of directions){
          const j=k+d
          if((k===start && d===-prior) || solid[j] || via[j]!==undefined || margin(j,box)<0) continue
          via[j]=k
          length[j]=length[k]+1
          if(prize[j]){
            bid(j,(k===start?380:140-8*length[j]) + 30*(prize[j]-1) - (reach[start] && k!==start?95:0))
          } else if(!reach[j]) queue.push(j)
        }
      }
    }
    const activationOrders=[], reserved={}
    while(activationOrders.length<activationCount){
      let best, high=-Infinity
      for(const b of bids){
        if(activationOrders.some(o=>o.soldierId===b.order.soldierId)) continue
        const score=b.score-(reserved[b.goal]?85:0)
        if(score>high){best=b;high=score}
      }
      if(!best) break
      reserved[best.goal]=true
      activationOrders.push(best.order)
    }
    return {activationOrders,strategyMemory:{}}
  },
  soldierBrain({self,objective,awarenessGrid,hasAdvancedThisActivation,cycleIndex,maxCycles}){
    const {box,path,last}=objective, start=square(self.position)
    const grid={}, backs={}, danger={}, friends=[]
    for(const c of awarenessGrid.cells){
      const k=start+c.dx+16*c.dy
      grid[k]=c
      if(c.contents==="FRIENDLY_ACTIVE") friends.push(k)
      if(c.contents!=="ENEMY_ACTIVE") continue
      const r=k-steps[c.facing]
      backs[r]=(backs[r]||0)+1
      for(const d of directions) danger[k+d]=(danger[k+d]||0)+1
    }
    const empty=k=>grid[k]?.contents==="EMPTY"
    const enemy=k=>grid[k]?.contents==="ENEMY_ACTIVE"
    const room=k=>margin(k,box)===0?(last?-185:-32):5*margin(k,box)
    let value=-Infinity,action={type:"TURN",direction:self.facing}
    function tryAction(v,type,direction){
      if(v>value){value=v;action={type,direction}}
    }
    const waypoint=path[path.indexOf(start)+1]
    for(const [dir,d] of Object.entries(steps)){
      const j=start+d, back=start-d
      if(!enemy(back)){
        const wait=hasAdvancedThisActivation?0:cycleIndex+1===maxCycles?-2000:-85
        const guard=empty(back) && danger[back] ? -230 : 0
        tryAction(wait+guard+room(start)+(enemy(j)?52:0),"TURN",dir)
      }
      if(d===-steps[self.lastSuccessfulMoveDirection]) continue
      const shove=enemy(j)
      let score=room(j)+14
      if(shove){
        const landing=j+d, face=steps[grid[j].facing]
        if(Math.abs(face)===Math.abs(d)) continue
        if(grid[landing].contents==="WALL") score+=650
        else if(empty(landing)){
          score+=165
          if(friends.includes(landing-face)) score+=440
          if(friends.some(k=>k!==start && k-steps[grid[k].facing]===landing)) score-=500
        } else continue
      } else if(!empty(j)) continue
      // The square vacated by a MOVE becomes our exposed rear.
      if((danger[start]||0)>(shove?1:0)) score-=310
      if(backs[j]) score+=560*backs[j]
      else if(!shove){
        if(danger[j]) score-=enemy(j+d)?35:115
        if(j===waypoint) score+=36
        if(cycleIndex+1<maxCycles){
          if(directions.some(t=>backs[j+t] && empty(j+t))) score+=107
          else if(directions.some(t=>empty(j+t) && !danger[j+t] &&
            directions.some(u=>backs[j+t+u] && empty(j+t+u)))) score+=49
        }
      }
      tryAction(score,"MOVE",dir)
    }
    return {action,soldierMemory:{}}
  }
}
`.trim()
