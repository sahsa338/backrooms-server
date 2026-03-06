// ════════════════════════════════════════════════════
//  БЭКРУМС — WebSocket сервер (без зависимостей socket.io)
//  npm install ws express
//  node server-socketio.js
// ════════════════════════════════════════════════════
const { WebSocketServer } = require('ws');
const http    = require('http');
const express = require('express');
const path    = require('path');

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server });
const PORT   = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname)));
app.get('/', (req,res) => res.sendFile(path.join(__dirname,'index.html')));

// rooms[code] = Map<playerId, {ws, data}>
const rooms = new Map();
function getRoom(code){ if(!rooms.has(code))rooms.set(code,new Map()); return rooms.get(code); }
function send(ws, obj){ if(ws.readyState===1) ws.send(JSON.stringify(obj)); }
function broadcast(roomCode, excludeId, obj){
  getRoom(roomCode).forEach((p,id)=>{ if(id!==excludeId) send(p.ws, obj); });
}
function broadcastAll(roomCode, obj){
  getRoom(roomCode).forEach(p=>send(p.ws, obj));
}

wss.on('connection', (ws) => {
  let myRoom=null, myId=null;

  ws.on('message', (raw) => {
    let msg; try{ msg=JSON.parse(raw); }catch{ return; }
    switch(msg.type){
      case 'join':{
        myId   = msg.id || ('p_'+Math.random().toString(36).slice(2,9));
        myRoom = msg.room || 'default';
        const name = String(msg.name||'Игрок').slice(0,24);
        const room = getRoom(myRoom);
        const playerData = { id:myId, name, x:msg.x||6, z:msg.z||6, yaw:0, hp:100, pages:0, avatar:msg.avatar||null, ya:!!msg.ya };
        room.set(myId, { ws, data: playerData });
        // Send existing players to newcomer
        const others=[];
        room.forEach((p,id)=>{ if(id!==myId) others.push(p.data); });
        send(ws, { type:'room_state', players:others, roomCode:myRoom });
        // Notify others
        broadcast(myRoom, myId, { type:'player_join', player:playerData });
        console.log(`[JOIN]  ${name} → "${myRoom}" (${room.size} players)`);
        break;
      }
      case 'move':{
        if(!myRoom||!myId)return;
        const p=getRoom(myRoom).get(myId);
        if(!p)return;
        Object.assign(p.data, {x:msg.x,z:msg.z,yaw:msg.yaw,hp:msg.hp,pages:msg.pages});
        broadcast(myRoom, myId, { type:'player_move', id:myId, x:msg.x, z:msg.z, yaw:msg.yaw, hp:msg.hp, pages:msg.pages });
        break;
      }
      case 'page_collected':
        if(myRoom) broadcast(myRoom, myId, { type:'page_collected', pageIdx:msg.pageIdx, byName:msg.byName });
        break;
      case 'chat':{
        if(!myRoom)return;
        const p=getRoom(myRoom).get(myId);
        const name=p?.data?.name||'Аноним';
        broadcastAll(myRoom, { type:'chat', name, msg:String(msg.msg||'').slice(0,120) });
        break;
      }
      case 'vote_start':  if(myRoom) broadcast(myRoom, myId, { type:'vote_start',  maps:msg.maps }); break;
      case 'vote_cast':   if(myRoom) broadcast(myRoom, myId, { type:'vote_cast',   id:myId, mapId:msg.mapId }); break;
      case 'vote_result': if(myRoom) broadcastAll(myRoom,    { type:'vote_result', mapId:msg.mapId }); break;
    }
  });

  ws.on('close', () => {
    if(!myRoom||!myId)return;
    const room=getRoom(myRoom);
    const name=room.get(myId)?.data?.name||myId;
    room.delete(myId);
    if(room.size===0) rooms.delete(myRoom);
    else broadcast(myRoom, null, { type:'player_leave', id:myId });
    console.log(`[LEAVE] ${name} ← "${myRoom}" (${room.size||0} left)`);
  });
});

server.listen(PORT, () => {
  console.log(`\n🟡 Бэкрумс сервер: http://localhost:${PORT}`);
  console.log(`   WebSocket: ws://localhost:${PORT}\n`);
});
