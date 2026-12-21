import { readFileSync } from "node:fs";
import { checkLocality, readLocalitiesWithSortingGuides, readPszok } from "./localities.mjs";

const example = new URL("../skills/ozimek-dashboard/assets/szczedrzyk.example.yaml", import.meta.url);
checkLocality(readFileSync(example, "utf8"), "szczedrzyk.yaml");
const localities = readLocalitiesWithSortingGuides();
const points = readPszok();
console.log(`Zweryfikowano przykład, ${localities.length} konfiguracji miejscowości, instrukcje segregacji i dane PSZOK (${points.size}).`);
