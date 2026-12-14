import OgamePageData from "../../util/OgamePageData.js";

/**
 * Selects a given amount of ships of unique type
 *
 * @param {number} shipID
 * @param {number} amount
 * @param {boolean} [shouldRefresh=true] - refresh after selection
 * @returns {number} real amount of ships selected
 */
export function selectShips(shipID, amount, shouldRefresh = true) {
  if (OgamePageData.page !== "fleetdispatch") return;
  const ship = fleetDispatcher.shipsOnPlanet.find((s) => s.id === shipID);
  if (!ship) return 0;

  const finalAmount = Math.min(amount, ship.number);
  fleetDispatcher.selectShip(shipID, finalAmount);
  if (shouldRefresh) fleetDispatcher.refresh();

  return finalAmount;
}

/**
 * Selects a given amounts of ships of multiple types
 *
 * @param {Record<number, number>} selectedShips - shipID, amount
 * @returns {Record<number, number>} real amount of ships selected - shipID, amount
 */
export function selectMultipleShips(selectedShips) {
  if (OgamePageData.page !== "fleetdispatch" || !selectedShips) return {};
  const actuallySelected = {};
  for (const [shipId, amount] of Object.entries(selectedShips)) {
    const id = Number(shipId);
    const chosenAmount = selectShips(id, amount, false);
    if (chosenAmount > 0) actuallySelected[id] = chosenAmount;
  }
  fleetDispatcher.refresh();

  return actuallySelected;
}
