'use strict';

// Minimal two-player room + message relay for Football Dynasty Online.
// Node.js 18+; install the single dependency with: npm install
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const rooms = new Map();
const clients = new Map();
const MAX_MESSAGE = 64 * 1024;

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from(crypto.randomBytes(6), b => alphabet[b % alphabet.length]).join('');
  } while (rooms.has(code));
  return code;
}
function send(ws, packet) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  // Snapshots are state updates, not history. When a slow client is backed up,
  // drop the stale frame and let the next one supersede it. Never drop input,
  // room, chat, or play-call messages.
  if (packet && packet.type === 'relay' && packet.payload && packet.payload.kind === 'snapshot' && ws.bufferedAmount > 96 * 1024) return false;
  try { ws.send(JSON.stringify(packet)); return true; } catch { return false; }
}
function safeName(value) {
  return String(value || 'Player').replace(/[<>\r\n]/g, '').trim().slice(0, 20) || 'Player';
}
function playersView(room) {
  return {
    host: room.host ? { name: room.host.name, ready: room.host.ready } : null,
    guest: room.guest ? { name: room.guest.name, ready: room.guest.ready } : null
  };
}
function broadcast(room, packet) {
  send(room.host && room.host.ws, packet);
  send(room.guest && room.guest.ws, packet);
}
function error(ws, message) { send(ws, { type: 'error', message }); }
function removeClient(ws) {
  const state = clients.get(ws);
  if (!state) return;
  clients.delete(ws);
  const room = state.room && rooms.get(state.room);
  if (!room) return;
  const slot = state.role;
  if (room[slot] && room[slot].ws === ws) room[slot] = null;
  if (!room.host && !room.guest) {
    clearTimeout(room.cleanupTimer);
    rooms.delete(room.code);
  } else {
    broadcast(room, { type: 'player-left', players: playersView(room), role: slot });
    if (room.guest) room.guest.ready = false;
    if (room.host) room.host.ready = false;
    broadcast(room, { type: 'room-state', players: playersView(room) });
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'football-dynasty-online', rooms: rooms.size }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('Football Dynasty Online relay is running.');
});
const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE, perMessageDeflate: false });

wss.on('connection', ws => {
  clients.set(ws, { room: null, role: null, name: 'Player' });
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return error(ws, 'Invalid message format.'); }
    if (!msg || typeof msg.type !== 'string') return error(ws, 'Missing message type.');
    const state = clients.get(ws);
    if (!state) return;

    if (msg.type === 'createRoom') {
      if (state.room) return error(ws, 'You are already in a room.');
      const code = makeCode();
      const room = { code, host: { ws, name: safeName(msg.name), ready: false }, guest: null, createdAt: Date.now() };
      rooms.set(code, room);
      state.room = code; state.role = 'host'; state.name = room.host.name;
      return send(ws, { type: 'room-created', room: code, role: 'host', players: playersView(room) });
    }

    if (msg.type === 'joinRoom') {
      if (state.room) return error(ws, 'You are already in a room.');
      const code = String(msg.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) return error(ws, 'Room not found. Check the code and try again.');
      if (room.guest) return error(ws, 'That room already has two players.');
      if (!room.host) return error(ws, 'The host has disconnected.');
      room.guest = { ws, name: safeName(msg.name), ready: false };
      state.room = code; state.role = 'guest'; state.name = room.guest.name;
      const players = playersView(room);
      send(ws, { type: 'room-joined', room: code, role: 'guest', players });
      send(room.host.ws, { type: 'player-joined', room: code, players });
      broadcast(room, { type: 'room-state', players });
      return;
    }

    if (msg.type === 'leaveRoom') {
      removeClient(ws);
      return send(ws, { type: 'left-room' });
    }

    const room = state.room && rooms.get(state.room);
    if (!room || !state.role || !room[state.role] || room[state.role].ws !== ws) return error(ws, 'Join a room first.');

    if (msg.type === 'ready') {
      room[state.role].ready = !!msg.ready;
      const players = playersView(room);
      // Explicit acknowledgement lets the requesting client update immediately,
      // while room-state keeps both lobby screens synchronized.
      send(ws, { type: 'ready-updated', role: state.role, ready: room[state.role].ready, players });
      broadcast(room, { type: 'room-state', players });
      return;
    }

    if (msg.type === 'startMatch') {
      if (state.role !== 'host') return error(ws, 'Only the host can start the match.');
      if (!room.host || !room.guest) return error(ws, 'Wait for the second player to join.');
      if (!room.host.ready || !room.guest.ready) return error(ws, 'Both players must be ready first.');
      const config = msg.config && typeof msg.config === 'object' ? msg.config : {};
      const clean = {
        home: String(config.home || 'nfl:PHI').slice(0, 64),
        away: String(config.away || 'nfl:DAL').slice(0, 64),
        quarterLength: Math.max(3, Math.min(15, Number(config.quarterLength) || 5)),
        difficulty: ['Rookie', 'Pro', 'All-Pro', 'All-Madden'].includes(config.difficulty) ? config.difficulty : 'Pro'
      };
      if (clean.home === clean.away) return error(ws, 'Choose two different teams.');
      broadcast(room, { type: 'match-start', config: clean });
      return;
    }

    if (msg.type === 'chat') {
      const text = String(msg.text || '').trim().slice(0, 180);
      if (!text) return;
      const peer = state.role === 'host' ? room.guest : room.host;
      if (peer) send(peer.ws, { type: 'chat', name: state.name, text });
      return;
    }

    if (msg.type === 'relay') {
      // Relay current input and the host's authoritative snapshots. Slow clients
      // should receive the newest state, not a queue of obsolete frames.
      const peer = state.role === 'host' ? room.guest : room.host;
      const payload = msg.payload;
      if (!payload || typeof payload !== 'object') return error(ws, 'Invalid relay payload.');
      if (peer) send(peer.ws, { type: 'relay', from: state.role, payload });
      return;
    }

    error(ws, 'Unknown message type.');
  });

  ws.on('close', () => removeClient(ws));
  ws.on('error', () => removeClient(ws));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Football Dynasty Online relay listening on port ${PORT}`);
});
process.on('SIGTERM', () => { clearInterval(heartbeat); server.close(() => process.exit(0)); });
process.on('SIGINT', () => { clearInterval(heartbeat); server.close(() => process.exit(0)); });
