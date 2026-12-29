/** Architecture family of a people. Peoples without their own art borrow the nearest of the three. */
export type Style = "classical" | "eastern" | "timber";
const of = (s: Style, names: string) => names.split(",").map((n): [string, Style] => [n, s]);
export const STYLES: Record<string, Style> = Object.fromEntries([
  ...of("classical", "Rome,Etruria,Carthage,Athens,Sparta,Epirus,Syracuse,Massalia,Rhodes,Macedon,Pergamon,Pontus,Bithynia,Cyrene,Bosporus"),
  ...of("eastern", "Babylon,Persis,Parthia,Media,Seleucids,Egypt,Nabataea,Saba,Judea,Tyre,Phoenicia,Numidia,Mauretania,Garamantes,Gerrha,Kush,Axum,Armenia,Bactria,Sogdia,Kushans,Maurya,Satavahana,Kalinga,Pandya"),
  ...of("timber", "Gaul,Germania,Britons,Caledonians,Belgae,Arverni,Cherusci,Suebi,Boii,Iberians,Lusitanians,Dacians,Thracians,Illyrians,Scythians,Sarmatians,Xiongnu,Colchis,Galatia,Han"),
]);
