# Intelligence Command Center · MEK Peripherals × Astrikos AI

A Three.js intro for the MEK Peripherals × Astrikos AI partnership: a spark, then one 3.5 s
**digital-twin scene** per dashboard (8 in all) with trending-keyword call-outs, then a globe
that shatters into the dashboard links. The scenes keep cycling in the centre of the hub,
with the 8 links down the sides. Every link opens in a new tab.

This is the MEK edition of the Tech Mahindra intro (https://github.com/productastrikos/techm-intro).

```bash
npm ci           # install exactly the locked versions (Node 20.19+)
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
npm run preview  # serve the built dist/ at http://localhost:4173
```

**`dist/` is committed and ready to upload** — it is the production build of this commit.

## The dashboards and their digital twins

| # | Dashboard | Link | What the 3D twin shows |
| --- | --- | --- | --- |
| 01 | Smart City Liveability Index | https://liveability-index.astrikos.xyz:8443/ | A city district: an index scan ring sweeps out from the centre and ward score pillars rise (green → red), elevated metro running, street traffic, rooftop AQI sensors and an air-quality hotspot |
| 02 | Port Management System | https://vpa.astrikos.xyz:8443/ | A bulk carrier sails its VTMS track past channel buoys into berth 2, an STS crane moves a container ship → quay, ore flows on the conveyors to the stockyard, an export rake runs on the rail siding |
| 03 | Airport Management System | https://airport.astrikos.xyz:8443/ | An aircraft rolls, rotates and climbs out, the ATC radar sweeps, approach lights chase, passengers and bags flow |
| 04 | Smart Campus Management | https://hip-poc.astrikos.xyz:8443/ | An industrial park: trucks run the gate road and spine, the gate boom lifts for them, dock lights turn busy as a truck arrives, rooftop solar feeds the substation, an AI patrol runs the perimeter |
| 05 | Mall Management System | https://mall-dt.astrikos.xyz:8443/ | Three floors round an atrium: shoppers circulate, riders on the escalators, the panoramic lift moves, store footfall heat, parking bays filling up |
| 06 | Smart Food Manufacturing | https://kiln.astrikos.xyz:8443/ | Silos → mixers (agitators turning) → tunnel oven (zones glowing, live bake profile drawn above) → spiral cooler → vision QC (rejects flash) → packing and palletiser |
| 07 | Cold Storage Management System | https://coldstorage-dt.astrikos.xyz:8443/ | Frozen and chilled chambers: a dock door is left open and warm air turns the dock red, the AI closes it and it recovers (the call-out flips to *Excursion Resolved*); cold airflow, a reefer backing in, a forklift putting away, condenser fans spinning |
| 08 | Data Center Management System | https://dcmesh.astrikos.xyz:8443/ | Racks with thermal anomalies that a predictive scan fixes, AI cooling flows, data on the overhead trays |

## Deploying to Hostinger

The build is plain static files with relative paths, so it works from `public_html` or any
sub-folder. No server-side code, no database, no third-party scripts or CDNs: fonts, logos
and code are all served from your own domain.

### Option A · File Manager upload

1. In hPanel open **Websites → your site → File Manager** and go to `public_html` (or a sub-folder).
2. Upload the **contents** of `dist/` (not the folder itself) — including the hidden `.htaccess`.
   Uploading a zip of the contents and choosing **Extract** is quickest.

### Option B · Git deployment (auto-updates from GitHub)

The `hostinger` branch of this repo holds only the built site (the contents of `dist/`).

1. In hPanel open **Websites → your site → Advanced → GIT**.
2. Repository `https://github.com/productastrikos/mek-landing.git`, branch **`hostinger`**,
   install path empty (= `public_html`, which must be empty for the first deploy).
   For a private repo, add the SSH key hPanel shows to the GitHub repo's **Deploy keys** and use the SSH URL.
3. Click **Deploy**; turn on auto-deployment if you want every push to go live.

To publish a change: edit `src/`, then

```bash
npm run build
git add -A && git commit -m "Describe the change"
git push origin main
git subtree push --prefix dist origin hostinger   # refreshes the deploy branch
```

### Security built in

- `dist/.htaccess` forces HTTPS, sends a strict **Content-Security-Policy** (only this site's own
  scripts, styles, fonts and images; no inline scripts, no `eval`, no plugins, no forms) plus
  HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`
  and `Cross-Origin-Opener-Policy`.
- It blocks hidden files and folders (`.git`, `.env`…), directory listings, stray config /
  backup / source-map files, and any request method other than GET and HEAD.
- The same CSP is also written into `index.html` at build time, so the page stays locked down
  even if the host ignores the header. Source maps are never shipped.
- Every dashboard link opens in a new tab with `rel="noopener noreferrer"`.
- Dependencies are pinned in `package-lock.json`; `npm audit` reports 0 vulnerabilities.
  Re-run `npm audit` before each release.

## Where things live

| What | File |
| --- | --- |
| Dashboard titles, hot keywords, **links**, loop speed | `src/config.js` |
| Brand accent colour (MEK orange) | `src/brand.js` |
| Captions, #keyword chips and the 3D call-outs for each scene | `src/intro/story.js` |
| Every intro timing | `src/intro/timeline.js` |
| Each dashboard's 3D scene, camera and live animations (movers, flows, alerts) | `src/intro/scenes.js` |
| Procedural structures and moving models (ship, train, truck, aircraft, forklift…) | `src/intro/shapes.js` |
| Intro sequencing, finale and the hub scene loop | `src/intro/Intro.js` |
| Hub link cards and their micro-animations | `src/hub/hub.js`, `src/hub/art.js` |
| Logos | `public/brand/` |

`public/brand/mek-peripherals.webp` is the official MEK Peripherals logo (from mekperipherals.com),
trimmed to its artwork and resized to 560 × 338. To swap it, replace the file and keep
`.logo-partner { aspect-ratio }` in `src/styles.css` in step with the new image.

## Behaviour

- The intro plays once per browser session, then the hub opens directly. **Skip**: button, `Esc`, `Enter` or `Space`. **Replay**: the refresh icon or `R`.
- In the hub, hovering or focusing a link shows that dashboard's scene and pauses the auto-advance; the active link's bar counts down to the next scene.
- Call-outs can ride moving objects (`follow` in `story.js`): the inbound vessel, the export train, the metro, the departing aircraft, the dock truck, the reefer and the mall lift.
- `prefers-reduced-motion` shows a still scene with no auto-advance. Without WebGL the links still work.
- Dev aids: `?intro` forces the intro; `?at=9.8` freezes it at that second for tuning (scene *n* starts at `3 + (n − 1) × 3.5` s).
