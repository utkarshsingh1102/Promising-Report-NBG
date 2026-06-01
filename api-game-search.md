# Calling the Game Icon API from Another Application

A detailed, end-to-end guide — from "what URL do I hit" to "how do I deploy this so my other app can actually reach it" to "production hardening."

---

## 1. The contract — what the API gives you

There are **two endpoints** designed for external callers. Pick whichever fits your consumer's shape.

### A. `GET /api/game/:name/icon.png` — returns the **raw image bytes**

Use this when your consumer wants to embed the icon directly (an `<img>` tag, a download, attaching to an email/PDF, saving to disk).

| | |
|---|---|
| **URL** | `http://<host>:3001/api/game/<URL-encoded game name>/icon.png` |
| **Method** | `GET` |
| **Query params** | `?store=appStore` or `?store=playStore` (optional — default is App Store first, fall back to Play Store) |
| **200 response** | Image bytes. `Content-Type: image/jpeg` or `image/png` (whatever the upstream CDN returned) |
| **Response headers** | `Cache-Control: public, max-age=86400` · `X-Game-Name: <URL-encoded name>` · `X-Game-Store: appStore\|playStore` |
| **404 response** | Plain text `Game not found` (game missing on both stores) |
| **502 response** | `Upstream icon fetch failed: <code>` (rare — Apple/Google CDN issue) |

### B. `GET /api/game/:name/icon` — returns a **JSON pointer**

Use this when your consumer prefers to download the image themselves directly from Apple's / Google's CDN, or wants metadata about which store served the icon.

```json
// 200 OK
{
  "found": true,
  "query": "Clash of Clans",
  "icon": "https://is1-ssl.mzstatic.com/.../512x512bb.jpg",
  "store": "appStore",
  "name": "Clash of Clans"
}

// 404 Not Found
{
  "found": false,
  "query": "made-up-game",
  "error": "Game not found on either store"
}
```

> **Encoding rule:** the game name is part of the URL path. Anything that isn't `[A-Za-z0-9_-]` must be URL-encoded. Most languages have a built-in for this — `encodeURIComponent` (JS), `urllib.parse.quote` (Python), `URLEncoder.encode` (Java), `url.PathEscape` (Go). **Don't** hand-build the URL with raw spaces or `&`.

### Matching behavior — how the API picks one result per store

Each store returns up to 5 candidates. The service picks **one** before responding, using these rules in order:

1. **Game-genre filter (always first).** Non-game apps are dropped entirely. So a productivity app named "Clash" will never beat a game named "Clash" — game genre wins, regardless of how close the name match is.
2. **If only one game-genre candidate remains** → it's returned.
3. **If multiple game-genre candidates remain** → the one whose **name is most similar** to the caller's query is returned. Similarity is the Dice coefficient on character bigrams of the lowercased, alphanumeric-stripped names — so `"Clash of Clans!"` and `"clash of clans"` are treated as identical.
4. **If zero game-genre candidates remain** → `{ "found": false }` for that store.

What this means for callers:

- **Use the full game title** for reliable results. `"Clash of Clans"` or `"Subway Surfers"` will hit similarity = 1.0 and return the exact match.
- **Short ambiguous queries return whichever name is bigram-closest**, which is usually — but not always — the most popular game. For example, `"Clash"` may return *Clash Royale* or *Color Clash* depending on which is a closer character-bigram match, **not** by upstream popularity.
- **The `name` field in the JSON response tells you what was matched.** If a caller sends `"Minecraft"` and gets `name: "Minecraft Trial"`, the service did its job — the real Minecraft simply wasn't in the upstream's top-5. Compare the response `name` against your query if you need to detect this and prompt the user to refine.
- **The two stores match independently.** Either, both, or neither can be `found: true`. They never cross-reference each other.

---

## 2. Calling from a browser (frontend)

### React / Vue / vanilla JS — easiest, no fetch needed

Just point an `<img>` tag at the binary endpoint. Browsers handle caching, decoding, and rendering automatically.

```jsx
function GameIcon({ name }) {
  const url = `https://games-api.example.com/api/game/${encodeURIComponent(name)}/icon.png`;
  return (
    <img
      src={url}
      alt={`${name} icon`}
      width={72}
      height={72}
      onError={(e) => { e.currentTarget.src = '/fallback-icon.png'; }}
    />
  );
}
```

The `onError` handler covers the 404 case (game not found) — the browser fires `error` on the `<img>`, you swap in a placeholder.

### When you need the URL only (e.g. to pass to a CDN, downloader, lightbox)

```js
async function fetchGameIconUrl(name) {
  const res = await fetch(
    `https://games-api.example.com/api/game/${encodeURIComponent(name)}/icon`
  );
  if (res.status === 404) return null;          // not found — handle gracefully
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  const { icon, store } = await res.json();
  return { icon, store };
}

const result = await fetchGameIconUrl('Clash of Clans');
if (result) console.log(result.icon, 'served from', result.store);
```

### CORS — the gotcha for browser callers

Browsers will **block** the request unless this service replies with `Access-Control-Allow-Origin` matching your consumer's origin. Configure it on the API server with the `CLIENT_ORIGIN` env var:

```bash
# server/.env
CLIENT_ORIGIN=https://my-other-app.com

# OR multiple origins
CLIENT_ORIGIN=http://localhost:3000,https://my-other-app.com,https://staging.my-app.com

# OR wide-open (fine for a public, read-only, non-authed API like this one)
CLIENT_ORIGIN=*
```

If you forget this step, you'll see this in the browser console:
> *Access to fetch at '…' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present.*

Server-to-server callers (Section 3) are **not** subject to CORS — it's purely a browser thing.

---

## 3. Calling from a backend (server-to-server)

No CORS to worry about. Three common shapes:

### Node.js / Express / Next.js API route

```js
// Returns the raw image as a Buffer — useful when you want to re-serve it,
// upload to S3, attach to an email, etc.
async function getGameIconBuffer(name) {
  const res = await fetch(
    `https://games-api.example.com/api/game/${encodeURIComponent(name)}/icon.png`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Game icon API failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// Or just get the URL
async function getGameIconUrl(name) {
  const res = await fetch(
    `https://games-api.example.com/api/game/${encodeURIComponent(name)}/icon`
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Game icon API failed: ${res.status}`);
  const { icon } = await res.json();
  return icon;
}
```

**Re-serving the image through your own backend** (e.g. to hide the upstream service or add auth):

```js
app.get('/my-app/games/:name/icon', async (req, res) => {
  const upstream = await fetch(
    `https://games-api.example.com/api/game/${encodeURIComponent(req.params.name)}/icon.png`
  );
  if (upstream.status === 404) return res.status(404).send('Not found');
  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(Buffer.from(await upstream.arrayBuffer()));
});
```

### Python (requests)

```python
import requests, urllib.parse

def get_game_icon_bytes(name: str) -> bytes | None:
    url = f"https://games-api.example.com/api/game/{urllib.parse.quote(name)}/icon.png"
    r = requests.get(url, timeout=10)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.content

def get_game_icon_url(name: str) -> str | None:
    url = f"https://games-api.example.com/api/game/{urllib.parse.quote(name)}/icon"
    r = requests.get(url, timeout=10)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()["icon"]

# Save to disk
data = get_game_icon_bytes("Subway Surfers")
if data:
    with open("subway.jpg", "wb") as f:
        f.write(data)
```

### Java (`java.net.http.HttpClient`)

```java
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;

HttpClient client = HttpClient.newHttpClient();

byte[] fetchIcon(String name) throws Exception {
    String encoded = URLEncoder.encode(name, StandardCharsets.UTF_8);
    HttpRequest req = HttpRequest.newBuilder()
        .uri(URI.create("https://games-api.example.com/api/game/" + encoded + "/icon.png"))
        .GET().build();
    HttpResponse<byte[]> res = client.send(req, HttpResponse.BodyHandlers.ofByteArray());
    if (res.statusCode() == 404) return null;
    if (res.statusCode() != 200) throw new RuntimeException("API error " + res.statusCode());
    return res.body();
}
```

### Go

```go
import (
    "fmt"
    "io"
    "net/http"
    "net/url"
)

func GetGameIconBytes(name string) ([]byte, error) {
    u := "https://games-api.example.com/api/game/" + url.PathEscape(name) + "/icon.png"
    resp, err := http.Get(u)
    if err != nil { return nil, err }
    defer resp.Body.Close()
    if resp.StatusCode == 404 { return nil, nil }
    if resp.StatusCode != 200 { return nil, fmt.Errorf("api: %d", resp.StatusCode) }
    return io.ReadAll(resp.Body)
}
```

### cURL (for testing / CI / shell scripts)

```bash
# Save the icon to disk
curl -fSL -o coc.jpg "https://games-api.example.com/api/game/Clash%20of%20Clans/icon.png"

# Just get the URL via JSON
curl -s "https://games-api.example.com/api/game/Clash%20of%20Clans/icon" | jq -r '.icon'

# Prefer Play Store icon
curl -s "https://games-api.example.com/api/game/Clash%20of%20Clans/icon?store=playStore"
```

---

## 4. Reachability — making the service callable from "out there"

`localhost:3001` is only reachable from your own machine. To let another app call it, host the service somewhere with a real address.

### Option 1 — Local network (testing only)
Run the server with `--host 0.0.0.0`. Any device on the same Wi-Fi can hit `http://<your-ip>:3001`. Find your IP with `ipconfig getifaddr en0` on macOS.

### Option 2 — Quick public tunnel (demos, prototypes)
With the service running locally, run in another terminal:
```bash
# Either of these gives you a public HTTPS URL pointing to localhost:3001
ngrok http 3001
cloudflared tunnel --url http://localhost:3001
```
You'll get a URL like `https://random-words-1234.ngrok-free.app` — share it with the consumer app. Goes away when you stop the command.

### Option 3 — Real deployment (production)

| Platform | Why it fits | Notes |
|---|---|---|
| **Render** | Free tier, native Node support, auto-deploys from GitHub | Set `npm install --prefix server` as build cmd, `npm start --prefix server` as start cmd |
| **Railway** | Same idea, slightly faster cold starts | Supports root-of-monorepo deployment well |
| **Fly.io** | Geographic distribution, Docker-based | Need a `Dockerfile` |
| **AWS EC2 / DigitalOcean droplet** | Full control | You manage TLS, process manager, updates |
| **Vercel / Netlify** | Avoid for this — `google-play-scraper` makes outbound HTTP scrapes that often time out on serverless. Stick to long-running Node hosts. |

For any of these:
- Deploy only the `server/` folder (the React client is separate).
- Set env vars: `PORT` (most platforms set this for you), `CLIENT_ORIGIN` (your consumer's origin or `*`).
- Put it behind HTTPS — every modern host does this for free via Let's Encrypt.

Once deployed, your consumer code uses `https://your-deployed-url.com/api/game/<name>/icon.png` instead of `http://localhost:3001/...`.

---

## 5. Production checklist — things to add before serious use

The service as written is good for demos and internal use. For real production traffic, add:

**Caching** — Currently every request triggers two upstream scrapes (~1–3 seconds). Add a Redis or in-memory cache keyed by lowercased game name with a 24-hour TTL. Most queries will repeat, and Apple/Google rarely change icons.

**Rate limiting** — Add `express-rate-limit` so a single caller can't burn through your Play Store scraper quota:
```js
const rateLimit = require('express-rate-limit');
app.use('/api/', rateLimit({ windowMs: 60_000, max: 60 }));
```

**API key auth** — If this is *not* a public service, gate it with a simple header check:
```js
app.use('/api/', (req, res, next) => {
  if (req.headers['x-api-key'] !== process.env.API_KEY) return res.status(401).end();
  next();
});
```
Then your consumer calls with `headers: { 'X-API-Key': '...' }`.

**Timeouts** — Wrap upstream calls with `AbortController` and a 10s ceiling so a stuck Play Store scrape doesn't hold the connection open forever.

**Request logging / observability** — Add `morgan` for access logs, and consider Sentry or a tracing tool if you'll need to debug upstream failures.

**HTTPS** — If self-hosting on a VM, terminate TLS at a reverse proxy (nginx, Caddy, or your platform's load balancer). Browsers will refuse to embed `http://` icons inside an `https://` page (mixed content).

---

## 6. Quick-reference cheat sheet

```
Endpoint:   GET http://<host>:3001/api/game/<encoded-name>/icon.png    →  image bytes
Endpoint:   GET http://<host>:3001/api/game/<encoded-name>/icon        →  { found, icon, store, name }

Optional query:  ?store=appStore | playStore       (default: appStore preferred)
Encoding:        encodeURIComponent(gameName)      (always)
404:             game not on either store
CORS env:        CLIENT_ORIGIN=*                   (server side, browser callers only)
Cache hint:      Cache-Control: public, max-age=86400
Probe headers:   X-Game-Name, X-Game-Store
```

---

## TL;DR

If your other application is a browser app: drop `<img src="https://your-host/api/game/<encodeURIComponent(name)>/icon.png" />` into your markup. Set `CLIENT_ORIGIN` on the server to your app's origin so CORS allows it.

If your other application is a backend service: `fetch` / `requests.get` against either endpoint. No CORS needed. Use the JSON variant if you want a URL, the `.png` variant if you want bytes.

If "out there" means anywhere beyond your own laptop: you need to deploy the server somewhere first — Render or Railway are the lowest-effort options for this Node + Express shape.
