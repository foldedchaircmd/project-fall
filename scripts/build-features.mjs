// Natural Earth 1:50m v5.1.2 (public domain) -> src/geo/features.json. Visual layer only.
import { readFileSync, writeFileSync } from "node:fs";
const read = (n) => JSON.parse(readFileSync(`/tmp/${n}.json`)).features;
const round = (line) => line.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
const parts = (g) => (!g ? [] : g.type === "Polygon" ? [g.coordinates[0]] : g.type === "MultiPolygon" ? g.coordinates.map((p) => p[0]) : g.type === "LineString" ? [g.coordinates] : g.coordinates);
const areas = (kind) => read("geography_regions_polys").filter((f) => (f.properties.FEATURECLA ?? f.properties.featurecla) === kind).flatMap((f) => parts(f.geometry).map(round));
writeFileSync("src/geo/features.json", JSON.stringify({
  mountains: areas("Range/mtn"),
  deserts: areas("Desert"),
  rivers: read("rivers_lake_centerlines").flatMap((f) => parts(f.geometry).map(round)),
}));
