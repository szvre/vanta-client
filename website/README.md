# Website

The page at https://vanta-client.pages.dev: plain HTML, CSS and JavaScript, hosted on Cloudflare Pages.

- `node website/build.mjs` builds `dist/` (needs `npm install` once and the release .exe in `release/`). The Download button gives that .exe, so build and publish the page again for every release.
- `node website/serve.mjs` shows it on http://localhost:4319.
- From `website/`: `wrangler pages deploy dist --project-name vanta-client --branch main --no-bundle` publishes it.

Partners are listed in `src/partners.json`: `[{ "name": "", "url": "https://", "text": "", "image": "file in public/partners", "paid": false }]`.
