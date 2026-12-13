# Football Dynasty Online Relay

This first online build provides private two-player rooms, six-character join codes, ready checks, room chat, and a WebSocket relay channel reserved for match input/state messages.

## Run locally

1. Install Node.js 18 or newer.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npm start`.
5. Open `Football_Dynasty_v7_Online_Lobby.html` and use `ws://localhost:3000` as the server address.

`/health` returns a small status response. The relay listens on port 3000 by default and uses `PORT` when deployed.

## Internet play

Deploy this folder to a Node hosting service that supports persistent WebSocket connections. Use the secure WebSocket URL (`wss://...`) from that service in the game. A static HTML host alone cannot run this relay.

## Current scope

The room/lobby transport is working as a separate layer. The actual football simulation is not yet synchronized between players. The next integration step is to send each player's controller input to the authoritative host simulation and broadcast live game-state snapshots to the other client.
