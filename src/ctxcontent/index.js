import { getLogger } from "../util/logger.js";
import { injectScript } from "../util/runContext.js";
import { contentContextInit } from "../util/service.callbackEvent.js";
import * as wait from "../util/wait.js";
import { getExpeditionType } from "./callbacks/expedition-type.js";
import { API_RELOAD_FLAG, DataHelper } from "./data-helper.js";
import { getLastCleanupTime, scheduleDailyStorageCleanup } from "./services/storage.cleanup.js";
import { storageLogger } from "./services/storage.logger.js";

const mainLogger = getLogger();

// PTRE team key held in the content script only for the lifetime of the tab.
// Pushed in from the page via `ptre.setTeamKey`; never persisted here.
let pendingPtreKey = "";

contentContextInit({
  storage: {
    /**
     * Settings reset "API data (players, planets, PTRE galaxy)": removes every `chrome.storage.local`
     * key of the current universe (`<U>`, `ogi-galaxy-<U>`, `<U>-*`) except `ogi-scanned-<U>` (own
     * settings line), then flags the next API refresh of this tab to bypass the browser cache.
     * The page reloads right after.
     * @return {Promise<string[]>} removed keys
     */
    resetUniverseApi: async function () {
      if (dataHelper?._galaxyFlushTimer) {
        clearTimeout(dataHelper._galaxyFlushTimer);
        dataHelper._galaxyFlushTimer = null;
      }
      const universeKey = new RegExp(`(^|-)${UNIVERSE}(-|$)`);
      const keys = Object.keys(await chrome.storage.local.get(null)).filter(
        (key) => universeKey.test(key) && key !== `ogi-scanned-${UNIVERSE}`
      );
      await chrome.storage.local.remove(keys);
      sessionStorage.setItem(API_RELOAD_FLAG, "1");
      storageLogger.log(`[${UNIVERSE}] storage reset, removed: ${keys.join(", ")}`);
      return keys;
    },
  },
  galaxy: {
    ingestSystem: function (galaxy, system, positions, additionnal, ptreKey = null, serverTime = null) {
      return dataHelper.ingestGalaxySystem(galaxy, system, positions, additionnal, ptreKey, serverTime);
    },
  },
  ptre: {
    setTeamKey: function (key) {
      pendingPtreKey = typeof key === "string" ? key : "";
      if (pendingPtreKey && dataHelper && dataHelper._galaxySnapshot) {
        dataHelper.rebuildGalaxyStorage(pendingPtreKey);
      }
    },
    setDebugLogs: function (enabled) {
      if (dataHelper) dataHelper._ptreDebugLogs = !!enabled;
    },
    importTeamPositions: function (playerId, positions) {
      return dataHelper ? dataHelper.importPtrePositions(playerId, positions) : 0;
    },
    galaxyInfo: function () {
      if (!dataHelper || !dataHelper.galaxyStorage) {
        return Promise.resolve({ systemCount: 0, lastGalaxyUpdateTS: -1, storageBytes: 0 });
      }
      let systemCount = 0;
      for (const g in dataHelper.galaxyStorage) {
        systemCount += Object.keys(dataHelper.galaxyStorage[g]).length;
      }
      const lastGalaxyUpdateTS = dataHelper.lastGalaxyUpdateTS ?? -1;
      const key = `ogi-galaxy-${UNIVERSE}`;
      return new Promise((resolve) => {
        try {
          chrome.storage.local.get([key], (result) => {
            let storageBytes = 0;
            const raw = result?.[key];
            if (typeof raw === "string") storageBytes = new Blob([raw]).size;
            resolve({ systemCount, lastGalaxyUpdateTS, storageBytes });
          });
        } catch (_) {
          resolve({ systemCount, lastGalaxyUpdateTS, storageBytes: 0 });
        }
      });
    },
    galaxyInfoAll: async function () {
      return { ...(await listGalaxyStorages()), lastCleanup: await getLastCleanupTime() };
    },
    galaxyDelete: function (universe) {
      if (typeof universe !== "string" || !/^[\w-]+$/.test(universe)) {
        throw new Error(`Invalid universe: ${universe}`);
      }
      if (universe === UNIVERSE) {
        return clearCurrentGalaxyStorage().then(() => true);
      }
      return chrome.storage.local.remove(GALAXY_KEY_PREFIX + universe).then(() => {
        storageLogger.log(`[galaxyStoragePTRE] ${GALAXY_KEY_PREFIX + universe} deleted`);
        return true;
      });
    },
  },
  messages: {
    expeditionType: getExpeditionType,
  },
});

const UNIVERSE = window.location.host.split(".")[0];
const GALAXY_KEY_PREFIX = "ogi-galaxy-";
let universes = {};
let currentUniverse = null;
let dataHelper = null;

/**
 * Lists every universe owning a persisted galaxy storage (`ogi-galaxy-<universe>`).
 * @return {Promise<{current: string, universes: {universe: string, systemCount: number, lastGalaxyUpdateTS: number, storageBytes: number}[]}>}
 */
async function listGalaxyStorages() {
  const storage = chrome.storage.local;
  // getKeys() (Chrome 130+) avoids loading every universe blob just to find the galaxy keys.
  const stored =
    typeof storage.getKeys === "function"
      ? await storage.get((await storage.getKeys()).filter((k) => k.startsWith(GALAXY_KEY_PREFIX)))
      : await storage.get(null);

  const list = [];
  for (const key in stored) {
    if (!key.startsWith(GALAXY_KEY_PREFIX)) continue;
    const raw = stored[key];
    let systemCount = 0;
    let lastGalaxyUpdateTS = -1;
    try {
      const json = JSON.parse(raw);
      lastGalaxyUpdateTS = json?.lastGalaxyUpdateTS ?? -1;
      for (const g in json?.galaxyStorage || {}) {
        systemCount += Object.keys(json.galaxyStorage[g]).length;
      }
    } catch (_) {
      // Corrupted entry: still listed so it can be deleted.
    }
    list.push({
      universe: key.slice(GALAXY_KEY_PREFIX.length),
      systemCount,
      lastGalaxyUpdateTS,
      storageBytes: typeof raw === "string" ? new Blob([raw]).size : 0,
    });
  }
  list.sort((a, b) => a.universe.localeCompare(b.universe));
  return { current: UNIVERSE, universes: list };
}

function clearCurrentGalaxyStorage() {
  if (dataHelper) {
    // A pending debounced flush would otherwise resurrect the deleted key.
    if (dataHelper._galaxyFlushTimer) {
      clearTimeout(dataHelper._galaxyFlushTimer);
      dataHelper._galaxyFlushTimer = null;
    }
    dataHelper.galaxyStorage = {};
    dataHelper.lastGalaxyUpdateTS = -1;
  }
  return chrome.storage.local
    .remove(GALAXY_KEY_PREFIX + UNIVERSE)
    .then(() => storageLogger.log(`[galaxyStoragePTRE] ${GALAXY_KEY_PREFIX + UNIVERSE} deleted`));
}

function processData() {
  if (dataHelper) {
    universes[UNIVERSE] = dataHelper;
  } else {
    universes[UNIVERSE] = new DataHelper(UNIVERSE);
  }
  universes[UNIVERSE].init().then(() => {
    try {
      const previousUpdate = universes[UNIVERSE].lastUpdate;
      universes[UNIVERSE].refreshPublicApiData().then(() => {
        if (pendingPtreKey && universes[UNIVERSE]._galaxySnapshot) {
          universes[UNIVERSE].rebuildGalaxyStorage(pendingPtreKey);
        }
        // The blob only holds the public API snapshot: when refreshPublicApiData() did not reload it
        // (throttled, already loading or failed), the stored copy is already up to date.
        if (universes[UNIVERSE].lastUpdate === previousUpdate) {
          storageLogger.debug(`[${UNIVERSE}] not rewritten: public API data not reloaded`);
          return;
        }
        let tempSaveData = { ...universes[UNIVERSE] };
        tempSaveData.lastUpdate = universes[UNIVERSE].lastUpdate.toJSON();
        tempSaveData.lastPlanetsUpdate = universes[UNIVERSE].lastPlanetsUpdate.toJSON();
        tempSaveData.lastPlayersUpdate = universes[UNIVERSE].lastPlayersUpdate.toJSON();
        // galaxyStorage lives in its own key `ogi-galaxy-<UNIVERSE>`; don't
        // duplicate it into the big blob or a manual reset gets resurrected
        // on next boot via Object.assign in main().
        delete tempSaveData.galaxyStorage;
        delete tempSaveData.lastGalaxyUpdateTS;
        // Same for scannedPlanets / scannedPlayers: their only source of truth is
        // `ogi-scanned-<UNIVERSE>` (init() always overwrites them on load).
        delete tempSaveData.scannedPlanets;
        delete tempSaveData.scannedPlayers;
        // Runtime-only setTimeout id; must not survive a reload.
        delete tempSaveData._galaxyFlushTimer;
        delete tempSaveData._lastFlushError;
        delete tempSaveData._galaxySnapshot;

        const saved = universes[UNIVERSE];
        chrome.storage.local.set({ [UNIVERSE]: tempSaveData }, function () {
          if (chrome.runtime.lastError) {
            storageLogger.error(`[${UNIVERSE}] not saved: ${chrome.runtime.lastError.message}`);
            return;
          }
          const planets = Object.values(saved.players ?? {}).flatMap((player) => player.planets ?? []);
          const universeTs = saved._galaxySnapshot?.timestamp;
          storageLogger.log(
            `[${UNIVERSE}] saved: ${Object.keys(saved.players ?? {}).length} players, ${planets.length} planets` +
              ` (${planets.filter((planet) => planet.moon > 0).length} moons)` +
              ` | universe.xml ${universeTs > 0 ? new Date(universeTs * 1000).toLocaleString() : "?"}`
          );
        });
      });
      dataHelper = universes[UNIVERSE];
    } catch (e) {
      storageLogger.error(`[${UNIVERSE}] processData failed`, e);
      universes = {};
    }
  });
}

document.addEventListener("ogi-chart", function (e) {
  injectScript("libs/chart.min.js", () => {
    injectScript("libs/chartjs-plugin-labels.js");
  });
});

window.addEventListener(
  "ogi-players",
  function (evt) {
    wait
      .waitFor(() => dataHelper)
      .then(() => {
        let request = evt.detail;
        let response = { player: dataHelper.getPlayer(evt.detail.id) };
        var clone = response;
        if (navigator.userAgent.indexOf("Firefox") > 0) {
          clone = cloneInto(response, document.defaultView);
        }
        clone.requestId = request.requestId;
        window.dispatchEvent(new CustomEvent("ogi-players-rep", { detail: clone }));
      });
  },
  false
);

window.addEventListener(
  "ogi-filter",
  function (evt) {
    let request = evt.detail;
    let response = {
      players: dataHelper.filter(evt.detail.name, evt.detail.alliance),
    };
    var clone = response;
    if (navigator.userAgent.indexOf("Firefox") > 0) {
      clone = cloneInto(response, document.defaultView);
    }
    clone.requestId = request.requestId;
    window.dispatchEvent(new CustomEvent("ogi-filter-rep", { detail: clone }));
  },
  false
);

document.addEventListener("ogi-clear", function (e) {
  dataHelper.clearData();
});
document.addEventListener("ogi-notification", function (e) {
  const msg = Object.assign({ iconUrl: "assets/images/logo128.png" }, e.detail);
  chrome.runtime.sendMessage({ type: "notification", universe: UNIVERSE, message: msg }, function (response) {});
});

export function main() {
  mainLogger.log("Starting OGame Infinity");

  if (!universes[UNIVERSE] || Object.keys(universes[UNIVERSE]).length === 0) {
    //chrome.storage.local.clear()
    chrome.storage.local.get([UNIVERSE], function (data) {
      if (data && Object.keys(data).length > 0) {
        try {
          let tempSaveData = data[UNIVERSE];
          tempSaveData.lastUpdate = new Date(tempSaveData.lastUpdate);
          tempSaveData.lastPlanetsUpdate = new Date(tempSaveData.lastPlanetsUpdate);
          tempSaveData.lastPlayersUpdate = new Date(tempSaveData.lastPlayersUpdate);
          universes[UNIVERSE] = new DataHelper(UNIVERSE);
          dataHelper = Object.assign(universes[UNIVERSE], tempSaveData);
          storageLogger.debug(
            `[${UNIVERSE}] loaded (last public API update: ${dataHelper.lastUpdate.toLocaleString()})`
          );
        } catch (e) {
          storageLogger.error(`[${UNIVERSE}] cannot be read, clearing ALL extension storage`, e);
          chrome.storage.local.clear();
        }
      } else {
        storageLogger.log(`[${UNIVERSE}] no stored public API data: first load`);
      }
      processData();
    });
  }

  injectScript("libs/lz-string.min.js", null, false);
  injectScript("libs/purify.min.js", null, false);
  injectScript("ogkush.js", null, true);

  scheduleDailyStorageCleanup(UNIVERSE);
}
