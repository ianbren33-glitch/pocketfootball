# Football Dynasty Online Relay – Ready-up Fix

This server is the same room and gameplay relay with an explicit ready acknowledgement added.

## Deploy
1. Replace the existing server repository's `server.js` with this `server.js`.
2. Keep the existing `package.json` (also included here) or replace it with the included version.
3. In Render, keep build command `npm install` and start command `npm start`.
4. Redeploy the existing Web Service. Your public Render URL does not change.
5. Both players should open `Football_Dynasty_v7_Online_Head_to_Head_Performance_Fixed_v3.html`.

## What changed
- The server now sends a `ready-updated` acknowledgement to the player who clicked Ready.
- It still broadcasts `room-state` to both players, preserving the shared authoritative ready flags.
- The browser build updates the local button immediately and then reconciles with server state.

## Local run
```bash
npm install
npm start
```
Health check: `GET /health`.
