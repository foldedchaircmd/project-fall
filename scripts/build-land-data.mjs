// Build a compact, deterministic land geometry asset from pinned Natural Earth GeoJSON.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const sourcePath = process.argv[2];
if (!sourcePath) throw new Error("Usage: node scripts/build-land-data.mjs /path/to/ne_50m_land.geojson");
const source = readFileSync(sourcePath);
const collection = JSON.parse(source.toString("utf8"));
if (!Array.isArray(collection.features)) throw new Error("Expected a GeoJSON FeatureCollection.");

const polygons = [];
for (const feature of collection.features) {
  const geometry = feature.geometry;
  if (!geometry) continue;
  const groups = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  for (const polygon of groups) {
    polygons.push(polygon.map((ring) => {
      const out = [];
      let px = 0, py = 0;
      for (const [lon, lat] of ring) {
        const x = Math.round(lon * 100), y = Math.round(lat * 100);
        if (out.length && x === px && y === py) continue;
        out.push(x - px, y - py);
        px = x; py = y;
      }
      return out;
    }));
  }
}
if (!polygons.length) throw new Error("No land polygons were generated.");

mkdirSync("src/geo", { recursive: true });
const compact = JSON.stringify(polygons);
writeFileSync("src/geo/land.json", compact);

const ringCount = polygons.reduce((n, polygon) => n + polygon.length, 0);
const pointCount = polygons.reduce((n, polygon) => n + polygon.reduce((m, ring) => m + ring.length / 2, 0), 0);
const provenance = {
  publisher: "Natural Earth",
  theme: "Physical vectors — Land",
  scale: "1:50m",
  sourceFile: "geojson/ne_50m_land.geojson",
  repository: "https://github.com/nvkelso/natural-earth-vector",
  repositoryRelease: "v5.1.2",
  repositoryCommit: "f1890d9f152c896d250a77557a5751a93d494776",
  sourceUrl: "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/f1890d9f152c896d250a77557a5751a93d494776/geojson/ne_50m_land.geojson",
  retrievalDateUtc: new Date().toISOString(),
  sourceSha256: createHash("sha256").update(source).digest("hex"),
  processedAsset: "src/geo/land.json",
  processedAssetSha256: createHash("sha256").update(compact).digest("hex"),
  polygonCount: polygons.length,
  ringCount,
  pointCount,
  coordinateEncoding: "Per-ring delta encoding of longitude/latitude in hundredths of a degree; duplicate consecutive rounded vertices omitted.",
  publicDomain: true,
  termsUrl: "https://www.naturalearthdata.com/about/terms-of-use/",
  note: "The overall repository snapshot tag v5.1.2 is distinct from the Natural Earth website catalogue's layer-specific version label for its standalone 1:50m Land download (4.0.0)."
};
writeFileSync("src/geo/PROVENANCE.json", JSON.stringify(provenance, null, 2) + "\n");
console.log("Generated Natural Earth asset", { polygonCount: polygons.length, ringCount, pointCount, bytes: Buffer.byteLength(compact), sourceSha256: provenance.sourceSha256, processedAssetSha256: provenance.processedAssetSha256 });
