import OGIData from "./OGIData.js";

export function calcNeededShips({ resources, fret, moreFret = false }) {
  const cargoCapacity = OGIData.json.ships[fret].cargoCapacity;
  let total = resources / cargoCapacity;
  if (moreFret) total *= 107 / 100;
  return Math.ceil(total);
}
