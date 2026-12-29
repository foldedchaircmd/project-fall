/** Historical architectural identity. Sprite families are decoupled from faction names. */
export type Style = "classical" | "eastern" | "timber";
export type Landmark = "amphitheatre" | "theatre" | "temple" | "ziggurat" | "greatHall" | "none";
export interface CultureProfile { style: Style; landmark: Landmark; family: string; nomadic: boolean }
const profile = (style: Style, landmark: Landmark, names: string, family: string = style, nomadic = false) =>
  names.split(",").map((name): [string, CultureProfile] => [name, { style, landmark, family, nomadic }]);
export const CULTURE_PROFILES: Record<string, CultureProfile> = Object.fromEntries([
  ...profile("classical", "amphitheatre", "Rome", "italic"),
  ...profile("classical", "temple", "Etruria", "italic"),
  ...profile("classical", "none", "Carthage", "punic"),
  ...profile("classical", "theatre", "Athens,Sparta,Epirus,Syracuse,Massalia,Rhodes,Macedon,Pergamon,Bithynia", "hellenic"),
  ...profile("classical", "none", "Cyrene", "greco-african"),
  ...profile("classical", "theatre", "Bosporus", "hellenic"),
  ...profile("eastern", "greatHall", "Persis", "achaemenid"),
  ...profile("eastern", "greatHall", "Parthia,Media,Armenia,Bactria,Sogdia", "iranian"),
  ...profile("eastern", "ziggurat", "Babylon", "mesopotamian"),
  ...profile("eastern", "temple", "Seleucids", "levantine"),
  ...profile("eastern", "temple", "Egypt", "egyptian"),
  ...profile("eastern", "temple", "Nabataea,Saba,Judea", "arabian"),
  ...profile("eastern", "none", "Tyre,Phoenicia,Gerrha", "levantine"),
  ...profile("eastern", "temple", "Kush,Axum", "nilotic"),
  ...profile("eastern", "temple", "Kushans,Maurya,Satavahana,Kalinga,Pandya", "south-asian"),
  ...profile("eastern", "none", "Numidia,Mauretania,Garamantes", "north-african"),
  ...profile("timber", "greatHall", "Gaul,Germania,Britons,Caledonians,Belgae,Arverni,Cherusci,Suebi,Boii,Iberians,Lusitanians,Dacians,Thracians,Illyrians,Colchis,Galatia", "western-timber"),
  ...profile("timber", "none", "Scythians,Sarmatians,Xiongnu", "steppe", true),
  ...profile("timber", "greatHall", "Han", "han"),
]);
const FALLBACK: CultureProfile = { style: "classical", landmark: "none", family: "unassigned", nomadic: false };
export function cultureProfile(name: string | undefined): CultureProfile {
  return name ? (CULTURE_PROFILES[name] ?? FALLBACK) : FALLBACK;
}
export const STYLES: Record<string, Style> = Object.fromEntries(Object.entries(CULTURE_PROFILES).map(([name, value]) => [name, value.style]));
export const landmarkLook = (landmark: Landmark): number =>
  landmark === "amphitheatre" ? 0 : landmark === "theatre" ? 1 : landmark === "temple" ? 2 : landmark === "greatHall" ? 3 : landmark === "ziggurat" ? 4 : -1;
