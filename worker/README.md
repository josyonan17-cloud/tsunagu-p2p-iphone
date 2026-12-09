# Signaling service

The Cloudflare Worker routes authenticated, short-lived WebRTC signaling messages between two registered peer IDs. Audio and chat media remain peer-to-peer. Presence is only queried for IDs already saved in a user's contacts; there is no public online-user directory or group-call room.

The app opens one WebSocket for its own profile ID. Users add the other person's ID once. When both contacts are online, the caller taps the call button and the recipient accepts the incoming call. Each profile is bound to a random secret stored in that browser; opening the same profile from a different device requires a different ID.

## Deploy

1. Install dependencies with `npm install`.
2. Authenticate with Cloudflare using `npx wrangler login`.
3. Deploy with `npm run deploy:signal`.
4. Set `SIGNAL_URL` in both app HTML files to `wss://tsunagu-signaling.qrothtein.workers.dev/ws`, then publish the static app.

The Worker allows WebSocket connections only from the configured GitHub Pages origin. Do not put an API token in the app or commit it to this repository.
