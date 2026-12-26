# Project Frontline — Map, Menu and Visual Design Brief

This document captures the player's map/menu/rendering feedback. These are approved design requirements and future development direction, not claims that the features already exist.

## 1. Main menu and map selection

Replace the current very simple setup overlay with a deliberately art-directed WWII-era operational command interface.

The menu should feel like a real strategy game's campaign/map room, not a generic SaaS dashboard or a pile of floating dark cards.

### Functional hierarchy
- The world/map selection is the primary visual focus.
- The player first chooses a geographical theatre/region.
- The player then chooses a map size/resolution.
- The chosen map should show a real map preview and clear metadata: region name, geographical extent, approximate land area, map resolution, and supported opponent count.
- Match settings (nation/player name, opponents, seed, later difficulty) should be secondary and visually quiet.
- Clear actions: select map, configure match, deploy/start.
- Selected state, disabled state, hover/focus, and back navigation must be visually consistent and accessible.
- The preview must be the actual selected geography, not a placeholder illustration or generic thumbnail.

### Region presets
Initial selectable theatres:
1. Entire World
2. Asia
3. Southeast Asia
4. Europe
5. British Isles
6. Russia
7. Middle East

Design the region selector so more areas can be added later without rewriting the menu.

### Map size presets
Provide four independent resolution/board-size choices for each region:
- Small
- Medium
- Big
- Large

The region controls *what geographical area is represented*. The size controls *how many playable cells / how much simulation detail is used within that same geographical extent*. Selecting a larger size must not silently change the region.

Suggested initial resolutions (Claude may tune these after measuring performance):
- Small: 320×180
- Medium: 480×270
- Big: 640×360
- Large: 960×540

Keep map dimensions aspect-aware and make sure start positions/opponents/land connectivity work at every supported size. Do not simply stretch a small random map to simulate a larger one.

## 2. Real-world geography

Use real landmass/coastline data to generate the selected regions. The current all-fictional procedural continent is only a temporary baseline.

Preferred starting dataset: Natural Earth vector land/coastline data. Natural Earth publishes public-domain land polygons, major islands, and related map themes at 1:10m, 1:50m, and 1:110m scales. Official links:
- Downloads: https://www.naturalearthdata.com/downloads/
- 1:10m physical vectors (land and coastline): https://www.naturalearthdata.com/downloads/10m-physical-vectors/
- Terms of use: https://www.naturalearthdata.com/about/terms-of-use/

Dataset guidance:
- 1:10m land polygons are appropriate for regional maps and close zoom.
- 1:50m / 1:110m generalized land shapes are suitable for broad world views and smaller resolutions.
- Natural Earth data is public domain per its terms; preserve source/version notes in the repository for provenance.
- Start with coastlines/landforms. Country boundaries are an optional cartographic overlay and must never become the player's territory ownership system.
- If political borders are displayed, treat them as a sourced map layer with a clearly documented dataset/date. Do not imply modern administrative borders are historical/WWII borders.
- Store prepared geographic data in an appropriate compact asset format; do not bundle huge unprocessed GIS downloads or runtime-load external APIs.
- Convert geographic coordinates into the selected map projection and clip to the theatre bounds. Choose a suitable projection for the view; do not stretch latitude/longitude directly into a rectangle without considering distortion.
- Keep ocean impassable for land expansion. Naval transport is future gameplay, not an accidental shortcut.
- Do not claim a map is historically accurate unless the border/terrain sources support that claim.

## 3. Visual direction — map renderer

The player's screenshot shows an overly gritty, noisy, checker-like texture and very chunky/dark ownership edges. It reads as a rough placeholder rather than intentional polished pixel art.

Keep pixel art, but make it refined:
- Use coherent, clustered pixel shapes and controlled texture rather than independent random noise on every tile.
- Reduce high-frequency per-tile colour variation. Use broader land/terrain regions and subtle low-frequency shading.
- Use a consistent, restrained terrain palette: clear readable land, forest, mountain, coast and water separation.
- Add terrain character through deliberate forms (forest clusters, ridgelines, coast detail, rivers later), not a uniform speckle overlay.
- Ownership should be easy to read with clean colours and a restrained boundary edge. Avoid thick, almost-black outlines around every pixel/tile.
- Maintain clear contrast between neutral terrain, player ownership, other nations, selection, and attack paths.
- The map must remain readable at far zoom and intentionally pixel-art at close zoom. Avoid blurry scaling and avoid making each tile look like a giant noisy square.
- Use deterministic visual generation: same map seed and settings must render the same terrain.

## 4. WWII-era interface design principles

Use an operational map-room language without turning it into a costume:
- restrained charcoal/navy/olive field colours;
- warm paper/ivory for primary readable text and map annotations;
- muted brass for selected states, borders, and important highlights;
- subdued signal red for danger/attack/warnings;
- deliberate typography hierarchy: distinctive display heading, highly legible UI body, compact technical labels;
- consistent spacing, alignment, grid, margins, border weights and button dimensions;
- strong information hierarchy and negative space;
- map first, controls second;
- functional visual feedback for selected region, size, seed, opponent count and deployment status.

Avoid:
- generic glassmorphism, random gradients, glowing outlines, giant rounded cards, arbitrary accent streaks, emojis, decorative fake military labels, fake data, noisy grunge overlays, and placeholder thumbnails.
- UI panels that cover most of the map.
- inconsistent typography, spacing, or randomly chosen colours.

## 5. Staged delivery

Do not attempt all of this in one short Claude session.

Recommended sessions:
1. Click-to-destination neutral expansion and route feedback (see NEXT_SESSION.md).
2. Real-world geography asset and region/resolution model; tests for all presets.
3. Map-selector flow and polished WWII command-room menu wired to the real map data.
4. Renderer polish: coherent terrain clusters, refined coast/ownership edges, legibility across zoom levels.
5. Full-map browser testing across World, Asia, Southeast Asia, Europe, British Isles, Russia and Middle East, and all supported sizes.

Each session: 12–15 minutes target, 17 minutes maximum, 6–7k generated tokens target, 8k hard ceiling. One coherent objective, checks, actual browser interaction, commit, and project memory update.
