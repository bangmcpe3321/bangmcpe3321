# Profile cards

Edit **`profile/config.json` only** for personal content, URLs, photo crop, stack,
projects and theme colors. Blank social URLs are labelled “not configured” and
their README cards link back to the links section. No personal contact details
are guessed. The selected portrait is the user-supplied `wall.jpg` illustration,
stored locally as `profile/assets/portrait.png` with a square face-focused crop.
About hashes are stable hashes of the displayed milestone text/date, not commit
IDs. Undated learning notes are explicitly undated.

```sh
npm ci
npm run fetch
npm run render
npm test
npm run preview
```

Preview: **http://127.0.0.1:4173**. The preview is localhost-only and serves only
generated SVGs, with light and dark panels at GitHub README width. No framework
or browser JavaScript is required. SVGs show their completed state when CSS
animations are unsupported or reduced motion is enabled.

## Data and automation

`npm run fetch` uses `GITHUB_TOKEN` and GitHub GraphQL. Never put a token in
configuration or commit it. With no token, fetching exits successfully without
writing data. A saved valid dataset is retained; otherwise rendering uses fixed,
visibly **SAMPLE** statistics, language shares and calendar values. A failed API
request does not replace existing data. `profile/data/` is ignored.

Public contribution figures cover the API’s returned contribution period; they
exclude private contribution totals. Stars and repository counts include owned
public repositories; languages sum byte sizes in owned **non-fork** public
repositories. Language percentages use largest-remainder rounding and total
exactly 100 squares. Current streak permits today to remain unfinished; equal
longest streaks use the earliest one in the returned calendar.

The workflow runs daily, manually, and on source/configuration pushes to `main`.
It uses the built-in `GITHUB_TOKEN` with `contents: write`; only changed
`README.md` and `profile/cards/` files are committed. Generated-card pushes do
not retrigger it. Enable repository Actions and permit workflow write access.
No third-party statistics service, private-contribution scope or extra secret
is required. Run the workflow manually after publishing to replace SAMPLE data.

## Assets and licenses

Every SVG embeds a JetBrains Mono WOFF2 subset containing only its rendered text.
The font is supplied by pinned `@fontsource/jetbrains-mono` (SIL Open Font
License); the license is retained in `profile/assets/OFL.txt`. Logos come from
pinned `simple-icons`, with simple line-art fallbacks where a logo is unavailable.
Brand marks remain subject to their owners’ trademark rules. Portrait artwork
retains its original rights; supplying an image does not establish its license.
The previous public GitHub avatar is retained as an unused alternative.
Raster-to-square processing uses pinned `sharp`.

Dependencies are exact versions and `package-lock.json` is included. The existing
repository assets and other workflows are preserved. No remote publication is
performed by the renderer or local preview.
