# BlenderGIS — real-world data for hero landmarks

BlenderGIS (https://github.com/domlysz/BlenderGIS) is a Blender add-on, not a library, so it
belongs in the **authoring** step only. Nothing at runtime depends on it.

Verified against the portable Blender 4.5.17 LTS shipped with this project (Python 3.11):
imports, enables, and registers all eight `importgis` operators.

## Install (portable Blender)

```powershell
$tmp = Join-Path $env:TEMP 'bgis'
git clone --depth 1 https://github.com/domlysz/BlenderGIS $tmp
$addons = Join-Path $env:APPDATA 'Blender Foundation\Blender\4.5\scripts\addons'
Copy-Item -Recurse $tmp (Join-Path $addons 'BlenderGIS')
```

Restart Blender, then enable *BlenderGIS* in Preferences > Add-ons.

## What it gives us

- `importgis.osm_query` — pull real building footprints / roads from Overpass for a landmark's
  coordinates. The Union Buildings plan is a real place; a traced footprint beats an invented one.
- `importgis.dem_query` — SRTM elevation for Table Mountain, Sani Pass, Chapman's Peak, so terrain
  heightfields are measured rather than eyeballed. Needs a free opentopography.org API key.
- `importgis.georaster` / `shapefile` — GeoTIFF and vector imports for anything else.

## Chain

1. BlenderGIS imports footprint + DEM at the real coordinates.
2. Decimate to the landmark's triangle budget (`forma | decimate(...)` also works on a GLB).
3. Export GLB to `public/assets/models/`.
4. Register it in `HERO_ASSETS` (`src/three/heroAssets.ts`); it is fitted to the plinth height,
   shadowed, and falls back to the procedural build if the file is missing.

## Licence

OpenStreetMap data is ODbL: attribution is required and already present in the landmark cards
("Wikipedia" / "OpenStreetMap" links). Keep it if any OSM-derived geometry ships.