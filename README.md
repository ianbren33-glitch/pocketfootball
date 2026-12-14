# Football Dynasty Online Relay (optimized)

Node.js 18+ WebSocket relay for two-player Football Dynasty matches. The server hosts private rooms, room codes, ready checks, chat, player input relay, and the host-authoritative game-state relay.

## Deploy/update

1. Upload `server.js`, `package.json`, and this README to your server repository.
2. Use build command `npm install` and start command `npm start`.
3. Redeploy the Render web service.
4. Both players open the same updated Football Dynasty HTML file and connect to the same `wss://` address.

## Local run

```bash
npm install
npm start
```

The server listens on `PORT` (default 3000). `GET /health` returns a basic health status.

## Performance behavior

The relay discards old `snapshot` messages when a recipient's WebSocket send buffer is above 96 KB. Player input, play calls, room state, and chat messages are not discarded by this rule. Compression is disabled because gameplay snapshots are small and compression adds CPU cost on low-powered hosts.

## Notes

This is a relay, not a game simulation server. The host's browser runs the authoritative football simulation. The guest sends controller actions and receives live snapshots.
