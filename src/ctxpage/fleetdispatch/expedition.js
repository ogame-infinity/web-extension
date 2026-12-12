import { getOption, setOption } from "../conf-options.js";
import { selectMultipleShips } from "./shipSelection.js";
import { calcNeededShips } from "../../util/calcNeededShips.js";
import { createDOM, changeOGSelect } from "../../util/dom.js";
import { getLogger } from "../../util/logger.js";
import { toFormattedNumber } from "../../util/numbers.js";
import OgamePageData from "../../util/OgamePageData.js";
import OGIData from "../../util/OGIData.js";
import Translator from "../../util/translate.js";
import { tooltip } from "../../util/tooltip.js";
import * as wait from "../../util/wait.js";
import itemImageID from "../../util/enum/itemImageID.js";
import itemType from "../../util/enum/itemType.js";
import ogiMode from "../../util/enum/ogiMode.js";
import planetType from "../../util/enum/planetType.js";
import playerClass from "../../util/enum/playerClass.js";
import ship from "../../util/enum/ship.js";
import { addTemplateSelector } from "./templates.js";

class expedition {
  logger;

  constructor() {
    this.logger = getLogger("expedition");
  }

  show(ogkush) {
    if (
      OgamePageData.page !== "fleetdispatch" ||
      OgamePageData.isOnVacation ||
      !fleetDispatcher.shipsOnPlanet.some((ship) => ship.number > 0)
    )
      return;

    try {
      const options = getOption("expedition");
      const btnExpe = createDOM("button", {
        class: `ogl-expedition ${options.cargoShip == ship.SmallCargoShip ? "smallCargo" : "largeCargo"}`,
      });

      // options

      const smallCargo = createDOM("div", {
        class: `ogl-option ogl-fleet-ship choice ogl-fleet-${ship.SmallCargoShip}`,
      });
      const largeCargo = createDOM("div", {
        class: `ogl-option ogl-fleet-ship choice ogl-fleet-${ship.LargeCargoShip}`,
      });
      smallCargo.classList.toggle("highlight", options.cargoShip === ship.SmallCargoShip);
      largeCargo.classList.toggle("highlight", options.cargoShip === ship.LargeCargoShip);
      smallCargo.addEventListener("click", () => updateCargoShip(ship.SmallCargoShip));
      largeCargo.addEventListener("click", () => updateCargoShip(ship.LargeCargoShip));
      const updateCargoShip = (selectedShip) => {
        btnExpe.className = `ogl-expedition ${selectedShip === ship.SmallCargoShip ? "smallCargo" : "largeCargo"}`;
        smallCargo.classList.toggle("highlight", selectedShip === ship.SmallCargoShip);
        largeCargo.classList.toggle("highlight", selectedShip === ship.LargeCargoShip);
        const options = getOption("expedition");
        options.cargoShip = selectedShip;
        setOption("expedition", options);
        OGIData.Save();
      };

      const sendProbe = createDOM("div", {
        class: `ogl-option ogl-fleet-ship choice ogl-fleet-${ship.EspionageProbe}`,
      });
      sendProbe.classList.toggle("highlight", options.sendProbe);
      sendProbe.addEventListener("click", () => {
        sendProbe.classList.toggle("highlight");
        const options = getOption("expedition");
        options.sendProbe = !options.sendProbe;
        setOption("expedition", options);
        OGIData.Save();
      });

      const sendCombat = createDOM("div", {
        class: `ogl-option ogl-fleet-ship choice ogl-fleet-${options.combatShip}`,
      });
      sendCombat.classList.toggle("highlight", options.sendCombat);
      sendCombat.addEventListener("click", () => {
        sendCombat.classList.toggle("highlight");
        const options = getOption("expedition");
        options.sendCombat = !options.sendCombat;
        setOption("expedition", options);
        OGIData.Save();
      });

      const expeditionRotation = createDOM("div", { class: "ogl-option choice-expedition-icon expedition-rotation" });
      expeditionRotation.classList.toggle("highlight", options.rotation);
      expeditionRotation.addEventListener("click", () => {
        expeditionRotation.classList.toggle("highlight");
        const options = getOption("expedition");
        options.rotation = !options.rotation;
        setOption("expedition", options);
        OGIData.Save();
      });

      const expeditionFleet = createDOM("div", { class: "ogl-option choice-expedition-icon expedition-fleet" });
      expeditionFleet.classList.toggle("highlight", options.standardFleet);
      expeditionFleet.addEventListener("click", () => {
        expeditionFleet.classList.toggle("highlight");
        const options = getOption("expedition");
        options.standardFleet = !options.standardFleet;
        setOption("expedition", options);
        OGIData.Save();
      });

      // combat ship selector

      const combatShipDiv = createDOM("div", { class: "ogk-expedition-options" });
      const combatShips = [ship.Reaper, ship.Destroyer, ship.Bomber, ship.Battlecruiser, ship.Battleship];
      combatShips.forEach((combatShip) => {
        const element = combatShipDiv.appendChild(
          createDOM("div", {
            class: `ogl-option ogl-fleet-ship choice ogl-fleet-${combatShip}`,
            "data-ship-id": combatShip,
          })
        );
        element.classList.toggle("highlight", combatShip === options.combatShip);
        element.addEventListener("click", () => updateCombatShip(combatShip));
      });

      const updateCombatShip = (selectedShip) => {
        const options = getOption("expedition");
        sendCombat.className = `ogl-option ogl-fleet-ship choice ogl-fleet-${selectedShip}`;
        sendCombat.classList.toggle("highlight", options.sendCombat);
        for (const child of combatShipDiv.children) {
          const id = Number(child.dataset.shipId);
          child.classList.toggle("highlight", id === selectedShip);
        }
        options.combatShip = selectedShip;
        setOption("expedition", options);
        OGIData.Save();
      };

      const optionsContainerDiv = createDOM(
        "div",
        {},
        combatShipDiv,
        createDOM(
          "div",
          { class: "ogk-expedition-options" },
          smallCargo,
          largeCargo,
          sendProbe,
          sendCombat,
          expeditionRotation,
          OgamePageData.commander || OgamePageData.admiral ? expeditionFleet : ""
        )
      );

      // add mx buttons to choose fleet template
      if (OgamePageData.commander) {
        addTemplateSelector("#standardfleettemplatecomponent", "commander");
      }
      if (OgamePageData.admiral) {
        addTemplateSelector("#expeditionfleettemplatecomponent", "admiral");
      }

      btnExpe.addEventListener("mouseover", () => tooltip(btnExpe, optionsContainerDiv, false, false, 750));
      btnExpe.addEventListener("click", () => this.#sendExpedition(ogkush));
      document.querySelector("#allornone .secondcol").appendChild(btnExpe);

      // do autoexpedition chain if enabled
      if (
        OgamePageData.mode == ogiMode.AUTOEXPEDITION &&
        fleetDispatcher.expeditionCount < fleetDispatcher.maxExpeditionCount &&
        fleetDispatcher.fleetCount < fleetDispatcher.maxFleetCount
      ) {
        btnExpe.click();
      }
    } catch (e) {
      this.logger.error(e);
    }
  }

  async #sendExpedition(ogkush) {
    //remove active class of .ogk-customMission buttons
    document.querySelectorAll(".ogk-customMission.ogl-active").forEach((btn) => {
      btn.classList.remove("ogl-active");
    });

    await wait.waitFor(() => !fleetDispatcher.loading);
    document.querySelector("#resetall").click();
    ogkush.expedition = true;
    ogkush.collect = false;
    document.querySelector("#missionsDiv").setAttribute("data", "false");

    const SHIP_EXPEDITION_POINTS = {
      [ship.SmallCargoShip]: 20,
      [ship.LargeCargoShip]: 60,
      [ship.LightFighter]: 20,
      [ship.HeavyFighter]: 50,
      [ship.Cruiser]: 135,
      [ship.Battleship]: 300,
      [ship.ColonyShip]: 150,
      [ship.Recycler]: 80,
      [ship.EspionageProbe]: 5,
      [ship.Bomber]: 375,
      [ship.Destroyer]: 550,
      [ship.DeathStar]: 45000,
      [ship.Battlecruiser]: 350,
      [ship.Reaper]: 700,
      [ship.Pathfinder]: 115,
    };

    const EXPEDITION_TIERS = [
      { maxTopScore: 1e4, expeditionPoints: 200, maxResources: 4e4 },
      { maxTopScore: 1e5, expeditionPoints: 2500, maxResources: 5e5 },
      { maxTopScore: 1e6, expeditionPoints: 6000, maxResources: 12e5 },
      { maxTopScore: 5e6, expeditionPoints: 9000, maxResources: 18e5 },
      { maxTopScore: 25e6, expeditionPoints: 12000, maxResources: 24e5 },
      { maxTopScore: 5e7, expeditionPoints: 15000, maxResources: 3e6 },
      { maxTopScore: 75e6, expeditionPoints: 18000, maxResources: 36e5 },
      { maxTopScore: 1e8, expeditionPoints: 21000, maxResources: 42e5 },
      { maxTopScore: Infinity, expeditionPoints: 25000, maxResources: 5e6 },
    ];

    const currentTier = EXPEDITION_TIERS.find((tier) => tier.maxTopScore > OGIData.json.topScore);
    const maxExpeditionPoints = currentTier.expeditionPoints;
    let maxResources = currentTier.maxResources;

    const options = getOption("expedition");

    if (OgamePageData.playerClass === playerClass.EXPLORER) {
      // explorer class bonus
      maxResources *= (1 + OGIData.json.explorerBonusIncreasedExpeditionOutcome) * OgamePageData.speed;
      // LF character class bonus
      maxResources *= 1 + (OGIData.json.lifeformBonus.classBonus?.explorer || 0);
    } else if (OgamePageData.playerClass === playerClass.WARRIOR || OgamePageData.playerClass === playerClass.MINER) {
      // general and collector class bonus
      maxResources *= OgamePageData.speed;
    }

    // LF expedition bonus
    maxResources *= 1 + (OGIData.json.lifeformBonus.expeditionBonus || 0);

    // expedition resource boost item bonus
    let resourceBoostItemBonus = 0;
    // expedition resource boost item has global effect, we look in the planet 1
    // TODO: move this lookup to empire processing and generate a bonus value, so we can drop .equipment_html
    const html = new window.DOMParser().parseFromString(OGIData.empire[0].equipment_html, "text/html");
    for (const div of html.querySelectorAll(".item_img")) {
      const hash = div.style.backgroundImage.split("/").pop()?.split(".")[0];
      const item = itemImageID[hash];
      if (item?.type === itemType.ExpeditionResources) {
        resourceBoostItemBonus = item.bonus;
        break;
      }
    }
    maxResources *= 1 + resourceBoostItemBonus;

    const availableShips = {
      [ship.SmallCargoShip]: 0,
      [ship.LargeCargoShip]: 0,
      [ship.LightFighter]: 0,
      [ship.HeavyFighter]: 0,
      [ship.Cruiser]: 0,
      [ship.Battleship]: 0,
      [ship.ColonyShip]: 0,
      [ship.Recycler]: 0,
      [ship.EspionageProbe]: 0,
      [ship.Bomber]: 0,
      [ship.Destroyer]: 0,
      [ship.DeathStar]: 0,
      [ship.Battlecruiser]: 0,
      [ship.Reaper]: 0,
      [ship.Pathfinder]: 0,
    };
    const selectedShips = { ...availableShips };

    fleetDispatcher.shipsOnPlanet.forEach((ship) => (availableShips[ship.id] = ship.number));
    let warningText = "";

    if (availableShips[ship.Pathfinder]) {
      selectedShips[ship.Pathfinder] = 1;
      maxResources *= 2; // Pathfinder bonus
    } else {
      warningText += Translator.translate(110) + "<br>";
    }

    if (options.sendProbe) {
      if (availableShips[ship.EspionageProbe]) {
        selectedShips[ship.EspionageProbe] = 1;
      } else {
        warningText += Translator.translate(109) + "<br>";
      }
    }

    if (options.sendCombat) {
      let combatShip = options.combatShip;
      if (!availableShips[combatShip]) {
        const combatShipPriority = [
          ship.Reaper,
          ship.Destroyer,
          ship.Bomber,
          ship.Battlecruiser,
          ship.Battleship,
          ship.Cruiser,
          ship.HeavyFighter,
          ship.LightFighter,
        ];
        combatShip = combatShipPriority.find((ship) => availableShips[ship]);
        if (combatShip === ship.HeavyFighter || combatShip === ship.Cruiser) {
          if (selectedShips[ship.Pathfinder]) {
            combatShip = 0;
          }
        } else if (combatShip === ship.LightFighter) {
          if (
            selectedShips[ship.Pathfinder] ||
            (options.cargoShip === ship.LargeCargoShip && availableShips[ship.LargeCargoShip])
          ) {
            combatShip = 0;
          }
        }
      }
      if (combatShip) {
        selectedShips[combatShip] = 1;
      } else {
        if (combatShip !== 0) warningText += Translator.translate(108) + "<br>";
      }
    }

    let expeditionPoints = 0;
    let cargoCapacity = 0;
    for (const ship in selectedShips) {
      expeditionPoints += selectedShips[ship] * SHIP_EXPEDITION_POINTS[ship];
      cargoCapacity += selectedShips[ship] * OGIData.json.ships[ship].cargoCapacity;
    }
    maxResources = Math.floor(maxResources * options.limitCargo);
    // minimum cargo ships needed to fulfill expedition points
    const minSC = Math.ceil((maxExpeditionPoints - expeditionPoints) / SHIP_EXPEDITION_POINTS[ship.SmallCargoShip]);
    const minLC = Math.ceil((maxExpeditionPoints - expeditionPoints) / SHIP_EXPEDITION_POINTS[ship.LargeCargoShip]);
    // always fulfill expedition points, cargo ships needed to fulfill desired maximum resources cargo space
    const maxSC = Math.max(
      minSC,
      calcNeededShips({ fret: ship.SmallCargoShip, resources: maxResources - cargoCapacity })
    );
    const maxLC = Math.max(
      minLC,
      calcNeededShips({ fret: ship.LargeCargoShip, resources: maxResources - cargoCapacity })
    );
    const cargoShip = options.cargoShip;
    const cargoShipsNeeded = cargoShip === ship.SmallCargoShip ? maxSC : maxLC;

    if (availableShips[cargoShip] >= cargoShipsNeeded) {
      selectedShips[cargoShip] = cargoShipsNeeded;
    } else {
      // select as many cargo ships as we can if there are not enough available
      const cargoShipExpeditionPoints = availableShips[cargoShip] * SHIP_EXPEDITION_POINTS[cargoShip];
      const remainingExpeditionPoints = maxExpeditionPoints - expeditionPoints - cargoShipExpeditionPoints;
      const cargoShipCargoCapacity = availableShips[cargoShip] * OGIData.json.ships[cargoShip].cargoCapacity;
      const remainingCargoCapacity = maxResources - cargoCapacity - cargoShipCargoCapacity;
      const otherCargoShip = cargoShip === ship.SmallCargoShip ? ship.LargeCargoShip : ship.SmallCargoShip;
      const maxOtherCargoShip = Math.max(
        Math.ceil(remainingExpeditionPoints / SHIP_EXPEDITION_POINTS[otherCargoShip]),
        calcNeededShips({ fret: otherCargoShip, resources: remainingCargoCapacity })
      );
      selectedShips[cargoShip] = availableShips[cargoShip];
      selectedShips[otherCargoShip] = Math.min(maxOtherCargoShip, availableShips[otherCargoShip]);
      warningText += Translator.translate(107) + "<br>";
    }

    // use fleet templates if activated and available
    let timeFleetTemplate = null;
    let speedFleetTemplate = null;
    if (options.standardFleet) {
      const selectShipsFromFleetTemplate = (fleetTemplate, templateType) => {
        if (templateType === options.standardFleetType) {
          for (const template of fleetTemplate) {
            if (template.id === Number(options.standardFleetId)) {
              if (!!template.fleetSpeed) speedFleetTemplate = template.fleetSpeed;
              if (!!template.expeditionTime) timeFleetTemplate = template.expeditionTime;
              let enoughShips = true;
              for (const ship in template.ships) {
                if (template.ships[ship] > availableShips[ship]) enoughShips = false;
              }
              if (enoughShips) {
                for (const ship in selectedShips) selectedShips[ship] = template.ships[ship] ?? 0;
                warningText = "";
              } else {
                warningText = Translator.translate(164) + "<br>" + warningText + "<br>";
              }
              break;
            } else {
              if (template.id == null) break;
            }
          }
        }
      };
      if (OgamePageData.admiral) {
        selectShipsFromFleetTemplate(expeditionFleetTemplates, "admiral");
      }
      if (OgamePageData.commander) {
        selectShipsFromFleetTemplate(standardFleetTemplates, "commander");
      }
    }

    // select expedition time and speed, using default options and templates
    const expeditionTime = timeFleetTemplate ? timeFleetTemplate : options.defaultTime;
    const expeditionSpeed = (speedFleetTemplate ? speedFleetTemplate : 100) / 10;
    changeOGSelect("#expeditiontime", expeditionTime);
    document.querySelector(`.ogl-fleetSpeed div[data-step="${expeditionSpeed}"]`).click();

    selectMultipleShips(selectedShips);
    if (warningText.length) fadeBox(warningText, true);

    document.querySelector(".send_none").click();
    if (fleetDispatcher.targetPlanet.position != 16) {
      // force own system in case no other position 16 system was selected
      // avoids wrong destination problems whith collect button missclicks
      document.querySelector(".ogl-coords #galaxyInput").value = OgamePageData.currentGalaxy;
      document.querySelector(".ogl-coords #systemInput").value = OgamePageData.currentSystem;
    }
    document.querySelector(".ogl-coords #positionInput").value = 16;
    fleetDispatcher.targetPlanet.position = 16;
    fleetDispatcher.mission = 15;
    fleetDispatcher.targetPlanet.type = 1;
    fleetDispatcher.refreshTarget();
    fleetDispatcher.updateTarget();
    fleetDispatcher.fetchTargetPlayerData();
    fleetDispatcher.refresh();
    document.querySelector(".ogl-moon-icon").classList.remove("ogl-active");
    document.querySelector(".ogl-planet-icon").classList.add("ogl-active");

    let link = "?" + new URLSearchParams({ page: "ingame", component: "fleetdispatch", oglMode: "6" }).toString();
    const originSystem = OgamePageData.currentGalaxy + ":" + OgamePageData.currentSystem;
    const destinationSystem = fleetDispatcher.targetPlanet.galaxy + ":" + fleetDispatcher.targetPlanet.system;

    // do not enable rotation of expeditions in a not own system, but keep same system for auto expedition
    if (originSystem != destinationSystem) {
      link +=
        "&" +
        new URLSearchParams({
          galaxy: fleetDispatcher.targetPlanet.galaxy,
          system: fleetDispatcher.targetPlanet.system,
          position: "16",
        }).toString();
    } else if (options.rotation) {
      const planetSystems = [];
      document
        .querySelectorAll(".planet-koords")
        .forEach((planet) => planetSystems.push(planet.textContent.split(":", 2).join(":")));
      const moonSystems = [];
      document
        .querySelectorAll(".moonlink")
        .forEach((moon) =>
          moonSystems.push(moon.parentElement.querySelector(".planet-koords").textContent.split(":", 2).join(":"))
        );

      // number of expeditions in the same expedition system, including the one we are going to send
      let sameExpeditionDestination = 1;
      await wait.waitFor(() => document.querySelector("#eventContent") !== null);
      document.querySelectorAll(".eventFleet td.destCoords").forEach((coords) => {
        if (
          coords.textContent.trim() == "[" + originSystem + ":16]" &&
          coords.parentElement.getAttribute("data-mission-type") == 15 &&
          coords.parentElement.getAttribute("data-return-flight") == "true"
        )
          sameExpeditionDestination++;
      });

      // there is any other different system to do expeditions?
      const moreExpeditionPlaces =
        OgamePageData.currentPositionType === planetType.moon
          ? moonSystems.some((moon) => moon != originSystem)
          : planetSystems.some((planet) => planet != originSystem);

      if (moreExpeditionPlaces && sameExpeditionDestination >= options.rotationAfter) {
        const rotate = (planet) => planet.nextElementSibling || OgamePageData.planetList[0];
        let nextPlanet = OgamePageData.currentPlanet;
        // if same system, try the next planet until we find a different system
        while (nextPlanet.querySelector(".planet-koords").textContent.split(":", 2).join(":") == originSystem) {
          nextPlanet = rotate(nextPlanet);
          // if place is not a planet row (planet overview on), go to first planet
          if (!nextPlanet.querySelector(".planet-koords")) nextPlanet = OgamePageData.planetList[0];
          // if place is a moon and system does not have it, try next planet until we find one
          if (OgamePageData.currentPositionType === planetType.moon) {
            while (!nextPlanet.querySelector(".moonlink")) {
              nextPlanet = rotate(nextPlanet);
            }
          }
        }
        let nextId = nextPlanet.id.split("-")[1];
        if (OgamePageData.currentPositionType === planetType.moon) {
          nextId = new URL(document.querySelector(`#planet-${nextId} .moonlink`).href).searchParams.get("cp");
        }
        link += "&" + new URLSearchParams({ cp: nextId }).toString();
      }
    }
    ogkush.onFleetSentRedirectUrl = link;
    ogkush.expedition = false;
  }
}

export default new expedition();
