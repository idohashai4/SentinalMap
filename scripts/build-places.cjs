// Run from the project root: npm i --no-save all-the-cities && node scripts/build-places.cjs
// Nearby-place names for telling same-named shapes apart. Source: GeoNames (CC BY 4.0), via the all-the-cities package.
const c = require("all-the-cities"); const me = (x, y) => y > 29 && y < 38 && x > 32 && x < 42;
const o = {}; let n = 0;
for (const p of c) { const [x, y] = p.loc.coordinates; if (!(p.population >= (me(x, y) ? 2000 : 50000) || (me(x, y) && /^PPL[AC]/.test(p.featureCode)))) continue;
  (o[p.country.toLowerCase()] ||= []).push(p.name.normalize("NFD").replace(/[\u0300-\u036f‘’`]/g, ""), +y.toFixed(2), +x.toFixed(2)); n++; }
require("fs").writeFileSync("public/places.json", JSON.stringify({ source: "GeoNames (geonames.org), CC BY 4.0", places: o })); console.log(n, require("fs").statSync("public/places.json").size);
