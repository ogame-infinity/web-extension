import { createDOM } from "../../util/dom.js";
import { getLogger } from "../../util/logger.js";
import OGIObserver from "../../util/observer.js";
import { fromFormattedNumber, toFormattedNumber } from "../../util/numbers.js";
import OgamePageData from "../../util/OgamePageData.js";
import OGIData from "../../util/OGIData.js";
import * as needsUtil from "../../util/needs.js";
import Translator from "../../util/translate.js";

class MovementPage {
  logger;

  constructor() {
    this.logger = getLogger("movementPage");
    this.movementDiv = null;
    this.fleetTimerId = null;
  }

  show(ogkush) {
    if (OgamePageData.page !== "movement") return;

    try {
      this.movementDiv = document.querySelector("#movementcomponent");

      const movementObserver = new OGIObserver();
      const myObs = movementObserver(
        this.movementDiv,
        () => {
          this.#movementUtils();
        },
        { subtree: false, childList: true }
      );
      this.#movementUtils();
    } catch (e) {
      this.logger.error(e);
    }
  }

  #movementUtils() {
    let lastFleetId = -1;
    let lastFleetBtn;
    const activeTimers = [];

    // clear previous interval global timer after ogame rebuilds fleet movements list
    if (this.fleetTimerId) {
      clearInterval(this.fleetTimerId);
      this.fleetTimerId = null;
    }

    this.movementDiv.querySelectorAll(".fleetDetails").forEach((fleet) => {
      // find last fleet
      const id = Number(fleet.id.replace("fleet", ""));
      const reversalElement = fleet.querySelector(".reversal a");
      if (id > lastFleetId && reversalElement) {
        lastFleetId = id;
        lastFleetBtn = reversalElement;
      }

      // build mission icon and add friendly mission colors
      const type = fleet.dataset.missionType;
      const originCoords = fleet.querySelector(".originCoords").textContent;
      if (OgamePageData.isOwnPlanet(originCoords.slice(1, -1))) {
        fleet.querySelector(".timer").classList.add("friendly");
        fleet.querySelector(".nextTimer")?.classList.add("friendly");
      }
      const missionIcon = createDOM("a", { class: `ogl-mission-icon ogl-mission-${type}` });

      // compute total ships of the fleet and build the details section
      const fleetInfo = fleet.querySelector(".fleetinfo");
      const values = fleetInfo ? fleetInfo.querySelectorAll("td.value") : [];
      let fleetCount = Array.from(values)
        .slice(0, OgamePageData.hasLifeforms ? -4 : -3)
        .reduce((total, element) => total + fromFormattedNumber(element.textContent), 0);
      // to get 1 ship in discoveries, as it does not have ".fleetinfo"
      fleetCount = Math.max(1, fleetCount);
      const destCoords = fleet.querySelector(".destinationCoords a").textContent;
      const destMoon = !!fleet.querySelector(".destinationData moon");
      if (reversalElement) {
        reversalElement.addEventListener("click", () => {
          needsUtil.displayLocksByCoords(destCoords.slice(1, -1), destMoon);
        });
      }
      const details = createDOM(
        "div",
        { class: "ogk-fleet-detail" },
        createDOM(
          "div",
          { class: "ogk-ships-count" },
          toFormattedNumber(fleetCount, null, true) + " " + Translator.translate(64)
        )
      );

      // build returning time timers
      if (reversalElement) {
        const back = reversalElement.title || reversalElement.dataset.tooltipTitle;
        const [day, month, year, h, m, s] = back.match(/\d+/g);
        const initialReturnTime = new Date(year, month - 1, day, h, m, s).getTime();
        const startTime = Date.now();
        const content = details.appendChild(createDOM("div", { class: "ogl-date" }));

        const updateTimer = () => {
          const elapsed = (Date.now() - startTime) * 2;
          const currentReturnTime = initialReturnTime + elapsed;
          content.textContent = getFormatedDate(currentReturnTime, "[d].[m].[y] - [G]:[i]:[s] ");
        };
        updateTimer();
        activeTimers.push({ content, updateTimer });
      }

      // append these new UI fleet elements to the DOM at once
      fleet.append(missionIcon, details);
    });

    // build last fleet back button
    if (lastFleetBtn) {
      lastFleetBtn.style.filter = "hue-rotate(180deg) saturate(150%)";
      const backLast = createDOM(
        "span",
        { class: "reload ogl-backLast" },
        createDOM(
          "a",
          { class: "dark_highlight_tablet" },
          createDOM("span", { class: "icon icon_link" }),
          createDOM("span", {}, " " + Translator.translate(172))
        )
      );
      backLast.addEventListener("click", () => lastFleetBtn.click());
      document.querySelector(".fleetStatus").appendChild(backLast);
    }

    // setup update timer
    if (activeTimers.length > 0) {
      this.fleetTimerId = setInterval(() => {
        for (let i = activeTimers.length - 1; i >= 0; i--) {
          // remove timer if content element is removed by ogame
          if (!activeTimers[i].content.isConnected) {
            activeTimers.splice(i, 1);
          } else {
            activeTimers[i].updateTimer();
          }
        }
        if (activeTimers.length === 0) {
          clearInterval(this.fleetTimerId);
          this.fleetTimerId = null;
        }
      }, 500);
    }
  }
}

export default new MovementPage();
