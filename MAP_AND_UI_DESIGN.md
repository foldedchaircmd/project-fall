# Project Frontline — Map, Menu and Visual Design Brief

This document defines approved direction and functional requirements. It is not a claim that any of these features already exist.

## Product direction
The player has confirmed that broad-front territorial expansion now feels right. Keep that gameplay loop stable. The next development focus is the map, main menu/map selector, and the in-game UI.

The map is the primary interface. The game should feel like a WWII-era operational strategy title, not a generic web dashboard.

## 1. Geographic theatre selection
The main menu must let the player select the actual geographical extent:
1. Entire World
2. Asia
3. Southeast Asia
4. Europe
5. British Isles
6. Russia
7. Middle East

A region selection is a real data-backed land/coastline map preview. It must never be an unrelated stock thumbnail or a procedural placeholder once the feature is delivered.

## 2. Independent map-size selection
Each region supports four independent simulation resolutions:
- Small: 320×180
- Medium: 480×270
- Big: 640×360
- Large: 960×540

Region is geographic coverage. Size is grid resolution/detail. Changing one must not silently change the other. If device performance requires a cap, explain and present it clearly rather than silently substituting a different setting.

## 3. Real-world physical geography
Preferred authoritative source: Natural Earth public-domain physical land/coastline vectors.

Official sources:
- Downloads: https://www.naturalearthdata.com/downloads/
- 1:10m physical vectors: https://www.naturalearthdata.com/downloads/10m-physical-vectors/
- 1:50m physical vectors: https://www.naturalearthdata.com/downloads/50m-physical-vectors/
- Terms: https://www.naturalearthdata.com/about/terms-of-use/

Official catalogue checked 27 Dec 2026:
- 1:10m Land polygons, including major islands: v5.1.1, listed download 3.12 MB.
- 1:50m Land polygons, including major islands: v4.0.0, listed download 446.47 KB.
- Natural Earth states that its hosted vector and raster data is public domain.
Verify the actual archive version, size, retrieval date and SHA-256 checksum during import, then write them in a provenance manifest. Prefer 1:10m as the default physical geometry for the selectable regions; consider 1:50m for a lighter entire-world level if it demonstrably improves performance. Do not download huge unrelated datasets.

### Geography requirements
- Land polygons/coastlines first. Ocean is impassable for land expansion.
- Store prepared geometry or compact raster/vector assets locally; no runtime API/network dependency.
- Deterministic processing; identical source, region, size and projection yield identical output.
- Explicit region bounds and map projection. Do not stretch raw lon/lat directly into a rectangular game grid.
- Handle the antimeridian/world wrap deliberately for Entire World and East Asia/Russia.
- Ensure Britain and other islands are separate land masses; they are not walk-connected by accident. Naval travel is a future system.
- Connected-land spawn checks and opponent placement must work for each supported map.
- Physical geography is not historical political geography. No current national borders presented as WWII borders. Political overlays, when later added, require separately sourced and dated data.
- Keep the current procedural map as a fallback until real maps are verified in browser.

## 4. Main menu and map selector
After the geography foundation is working, redesign the menu as a genuine WWII-era operational map-room interface.

### Layout and hierarchy
- The actual map preview dominates the screen.
- A restrained map/theatre rail selects World, Asia, Southeast Asia, Europe, British Isles, Russia and Middle East.
- Map-size choices sit alongside the preview and are clearly independent from region.
- A narrow mission/deployment panel holds nation name, opponents, seed and later difficulty.
- Selected map information shows region, grid resolution, land area/extent, and supported opponent count only when those values are real.
- A strong deploy/start action appears after the map and setup are selected.
- Back, selected, disabled, hover, focus and confirmation states are all designed and functional.
- The preview must be generated from the actual selected region/size.

### Art direction
Use WWII operational map-room language without turning the interface into a costume:
- restrained charcoal/navy/olive field colours;
- warm parchment/ivory text and cartographic annotations;
- muted brass for selected states and important highlights;
- subdued signal red for combat/warnings;
- deliberate typography hierarchy: distinctive but legible display face, highly readable body face, compact technical labels;
- consistent grids, spacing, alignment, margins, border weights, button dimensions;
- strong negative space and clear hierarchy;
- map first, controls second.

Avoid:
- generic glassmorphism, random gradients, glowing outlines, giant rounded cards, arbitrary accent strokes, emojis, fake data, decorative military labels, noisy grunge and placeholder thumbnails;
- panels covering most of the map;
- mismatched typography, random spacing and visually unrelated widgets.

## 5. In-game HUD and secondary UI
Restyle all gameplay UI so the main menu and game feel like the same designed product:
- top status strip: ready troops, committed troops, troop growth, owned land;
- attack strength control integrated into the command/status strip rather than an isolated generic slider card;
- nation/leaderboard panel with clean alignment and subtle nation swatches;
- contextual event/message feed with concise operational language;
- selected-region/start-position overlays and match-end report;
- readable control hints, settings and future pause/speed controls.

Preserve existing gameplay information and functionality. Do not remove important numbers just to make the interface minimalist. Avoid excessive panels, clutter, low contrast or tiny unreadable labels.

## 6. Map rendering and pixel-art refinement
The current screenshot shows noisy checker-like variation and overly dark/chunky ownership edges.

Keep pixel-art but refine it:
- coherent clustered terrain forms rather than independent noise on each tile;
- broad, deterministic land-cover shapes and subtle low-frequency shading;
- legible distinctions between lowland, forest, mountain, coast and water;
- ownership as clean, readable coloured regions with restrained cartographic boundaries, not thick near-black outlines on every tile;
- clear contrast among neutral land, national colours, selection and attack state;
- crisp nearest-neighbour scaling and readable detail at overview and close zoom.
Do not just lower contrast globally; use designed terrain shapes and clustered visual language.

## 7. Staged production sessions
Do not cram the complete design into one short Claude session.

1. **Real geography foundation:** import a compact Natural Earth physical-land source, define region catalog/projections and size presets, generate deterministic land masks; prove at least World and Europe in browser.
2. **Main menu and map selector:** build a polished WWII operational command-room UI using the real map previews; region and size must be fully wired to the actual map generator.
3. **In-game UI:** restyle HUD, attack controls, leaderboard, notifications, settings and match-end screen in the same design language.
4. **Terrain renderer polish:** remove gritty per-tile noise, create coherent terrain clusters, refine ownership boundaries and zoom-level presentation.
5. **Full geography QA:** test all seven regions across all four sizes, valid starts, opponent distribution, coastlines, connectivity and performance.

Each Claude session:
- target 12–15 minutes, hard stop 17 minutes;
- target 6,000–7,000 generated tokens, absolute max 8,000;
- one coherent task only;
- actual build/test/browser interaction;
- honest verification report;
- real commit/push;
- update PROJECT_MEMORY.md and NEXT_SESSION.md.
