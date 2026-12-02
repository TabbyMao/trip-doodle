# Trip Doodle

**Live site: https://trip-creater.pages.dev**

A cute, hand-drawn trip planner. Search places, pin them on a real map, mark the must-go spots, add notes, and get a day-by-day itinerary with travel times. Each day can be viewed as an illustrated "scenic-area guide" map. The interface is available in English and Chinese (中文 / EN button in the header).

Everything runs on free public services: no API keys, no accounts, no credit card.

## Features

- **Real map**: street map (CARTO Voyager) and satellite imagery (Esri World Imagery). Drag, scroll-zoom and pinch-zoom.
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
- **Hand-drawn day maps**: "Doodle map" loads roads, parks, water, land use, trees and buildings for that day's area from OpenStreetMap and draws them in an illustrated style: cartoon trees, rippled water, 2.5D houses, street names along the roads, and a small illustration for each stop with its number and name plate.
- **Storage**: trips are saved in your browser (localStorage). Use Settings → Export / Import to move a trip to another device.
- **Language**: English / Chinese, remembered per browser.

## Deploying (Cloudflare Pages, free)

This is a static site with no build step.

1. Put all files from this folder in the GitHub repository `TabbyMao/trip-creater`.
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → choose `trip-creater`.
3. Build settings: Framework preset **None**, Build command **empty**, Build output directory **`/`**.
4. **Save and Deploy**. The site appears at `https://trip-creater.pages.dev` (Cloudflare adds a suffix if that name is taken; update the link at the top of this file if so). Every push to GitHub redeploys automatically.

Local preview: run `python3 -m http.server` in this folder and open http://localhost:8000.

## Free services used

| Purpose | Service | Notes |
|---|---|---|
| Street tiles | CARTO Voyager | Free for light, non-commercial use; attribution required |
| Satellite tiles | Esri World Imagery | Attribution required; heavy use is subject to Esri's terms |
| Search | Photon (komoot), Nominatim | Public services; avoid bulk requests |
| Routing | FOSSGIS OSRM (routing.openstreetmap.de) | Public service; fair use |
| Doodle map data | Overpass API (OpenStreetMap) | Public service; results are cached in the browser |

Attribution is shown at the bottom right of the map. These public services are occasionally busy; the page then shows a "Try again" button.

## Files

```
index.html      page
style.css       styles (fixed light theme, ignores system dark mode)
js/util.js      helpers, hand-drawn lines, Web Mercator projection, translation helper
js/i18n.js      English strings
js/map.js       small map engine (tiles, pan, zoom, draggable pins)
js/art.js       hand-drawn day map: Overpass data → illustration
js/planner.js   routes (OSRM) and the itinerary algorithm
js/app.js       interface and interactions
```
