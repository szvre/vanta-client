# Vanta online service

Friends, chat, online status, join codes, and the "plays on Vanta" check behind the tab-list logo.

- `core.mjs`: all features, independent of the host.
- `worker.mjs`, `wrangler.jsonc`: the live service on Cloudflare (one Durable Object with its own SQLite database).
- `server.mjs`: the same service on any computer with Node 20+, without dependencies. With `FORWARD_TO` and `FORWARD_KEY` it only passes requests on to the live one, for older launchers that know an earlier address.
- `proof.mjs`, `mojang-keys.mjs`: check what Mojang has signed.

## How sign-in works

1. The launcher (or the game) gets two things from Mojang: the player's certificate (the key pair for signed chat) and the signed profile with name and skin.
2. It asks `/v1/auth/challenge` for a one-time `serverId` and signs it with the certificate's key.
3. `/v1/auth/verify` checks Mojang's signatures and the signed challenge, then issues a session token that lasts 30 days.

The service never asks Mojang (Mojang refuses requests from Cloudflare) and never sees a Microsoft or Minecraft token or password. Launchers up to 0.2.0 use the check Minecraft servers do instead; that works through `server.mjs`.

## Run

```
npx wrangler deploy        # Cloudflare, from this folder
node server.mjs            # anywhere else: PORT=8787, DATA_DIR=./data
```

Set the launcher's `MAIN_VITE_SERVICE_URL` in `.env` to the public URL. It reaches the game as `-Dvanta.service`.

## Data kept

- usernames, UUIDs and skin addresses
- friend lists and friend requests
- the last 200 messages per conversation
- unread counts
- the setting whether friends see the current server

Online status and join codes are held in memory only.
