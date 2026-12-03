# Trip Doodle

**Live site: https://trip-creater.pages.dev**

A cute, hand-drawn trip planner. Search places, pin them on a real map, mark the must-go spots, add notes, and get a day-by-day itinerary with travel times. Each day can be viewed as an illustrated "scenic-area guide" map. The interface is available in English and Chinese (中文 / EN button in the header).

Everything runs on free public services: no API keys, no accounts, no credit card.

## Features

- **Real map**: street map (OpenStreetMap) and satellite imagery (Esri World Imagery). Drag, scroll-zoom and pinch-zoom.
- **Search**: Photon and Nominatim (OpenStreetMap), biased to the current map centre. You can also click the map to add a place, paste `name | lat, lng`, paste a Google Maps link, or paste many lines at once.
- **Draggable pins** to correct positions.
- **Must-go and notes**: star the places you must visit; add notes such as dishes to order or things to do.
- **Automatic itinerary**:
  - groups places into days by area, so each day stays in one part of town
  - orders each day to avoid backtracking and nudges restaurants toward lunch and dinner time
  - a place in the "Stay" category is the start and end of every day
  - must-go places are always scheduled; if time runs out, optional places are left out and listed
  - reorder stops or move them between days by hand
- **Real routes**: walking and driving times come from the free FOSSGIS OSRM servers and follow real roads. There is no free live transit service, so transit times are estimated from distance (marked ≈). Every leg links to Google Maps for live directions.
- **Hand-drawn day maps from satellite imagery**: "Doodle map" loads the satellite image of that day's area and turns it into an illustration in the browser: each pixel is classified as water, grass, trees, roofs, pavement or sand, the regions are smoothed and painted in a pastel palette, and their borders are inked. On top it draws OpenStreetMap water outlines, roads with street names, cartoon trees and a small illustration for each stop with its number and name plate. If satellite imagery can't be loaded, it falls back to drawing everything (including 2.5D buildings) from OpenStreetMap data.
- **Storage**: trips are saved in your browser (localStorage). Use Settings → Export / Import to move a trip to another device.
- **Language**: English / Chinese, remembered per browser.

## Deploying (Cloudflare Pages, free)

This is a static site with no build step.

The site lives in `public/`. `wrangler.jsonc` tells Cloudflare to serve that folder as static assets.

- **Pages (used for the live site)**: Workers & Pages → Create → Continue to Pages → Connect to Git → `TabbyMao/trip-creater` → Framework preset **None**, Build command empty, Build output directory **`public`**.
- **Workers (alternative)**: connect the repo in the Workers flow and keep the default Deploy command `npx wrangler deploy`; `wrangler.jsonc` points it at `public/`.

Every push to GitHub redeploys automatically.

Local preview: run `python3 -m http.server -d public` and open http://localhost:8000.

## Free services used

| Purpose | Service | Notes |
|---|---|---|
| Street tiles | OpenStreetMap standard tiles | Free for light use under the OSM tile usage policy; attribution required |
| Satellite tiles | Esri World Imagery | Used for the satellite view and as the source of the doodle maps; attribution required; heavy use is subject to Esri's terms |
| Search | Photon (komoot), Nominatim | Public services; avoid bulk requests |
| Routing | FOSSGIS OSRM (routing.openstreetmap.de) | Public service; fair use |
| Doodle map data | Overpass API (OpenStreetMap) | Public service; results are cached in the browser |

Attribution is shown at the bottom right of the map. These public services are occasionally busy; the page then shows a "Try again" button.

## Files

```
wrangler.jsonc         Cloudflare config (serves public/ as static assets)
public/index.html      page
public/style.css       styles (fixed light theme, ignores system dark mode)
public/js/util.js      helpers, hand-drawn lines, Web Mercator projection, translation helper
public/js/i18n.js      English strings
public/js/map.js       small map engine (tiles, pan, zoom, draggable pins)
public/js/art.js       hand-drawn day map: Overpass data → illustration
public/js/planner.js   routes (OSRM) and the itinerary algorithm
public/js/app.js       interface and interactions
```
