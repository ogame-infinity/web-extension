import { getLogger } from "../../../util/logger.js";
import { messagesTabs } from "../../../ctxpage/messages/index.js";
import OGIData from "../../../util/OGIData.js";
import MessageType from "../../../util/enum/messageType.js";
import ship from "../../../util/enum/ship.js";
import { toFormattedNumber } from "../../../util/numbers.js";
import { createDOM } from "../../../util/dom.js";
import * as standardUnit from "../../../util/standardUnit.js";
import Translator from "../../../util/translate.js";
import { fleetCost } from "../../../util/fleetCost.js";

class AnomalyMessagesAnalyzer {
  #logger;
  #messages;

  constructor() {
    this.#logger = getLogger("AnomalyMessagesAnalyzer");
  }

  support(tabId) {
    return [messagesTabs.COMMON].includes(tabId);
  }

  analyze(messageCallable, tabId) {
    this.#messages = messageCallable();

    this.#parseAnomalyMessages();
  }

  #addStandardUnit(anomaly, message) {
  
    const msgTitle = message.querySelector(".msgHeadItem .msgTitle");
    const standardUnitSum = standardUnit.standardUnit(anomaly.loot || [0, 0, 0]) + standardUnit.standardUnit(fleetCost(anomaly.fleet || {}));
    const amountDisplay = `${toFormattedNumber(standardUnitSum, [0, 1], true)} ${standardUnit.unitType()}`;

    msgTitle.appendChild(
      createDOM("span", { class: `ogk-label ${standardUnitSum < 0 ? "ogi-negative" : ""}` }, amountDisplay)
    );
  }

  #getAnomalyMessages() {
    const messages = [];
    this.#messages.forEach((message) => {
      const anomalies = OGIData.anomalies;
      const anomalySums = OGIData.anomalySums;
      const msgId = message.getAttribute("data-msg-id");

      if (
        parseInt(message.querySelector(".rawMessageData")?.getAttribute("data-raw-messagetype")) !== MessageType.anomaly
      )
        return;
      
      // Already exist?
      if (anomalies && anomalies[msgId]) {
        message.classList.add("ogk-anomaly");
        this.#addStandardUnit(anomalies[msgId], message);
        return;
      }

      const newDate = new Date(message.querySelector(".rawMessageData").getAttribute("data-raw-date"));
      const datePoint = `${newDate.getDate().toString().padStart(2, "0")}.${(newDate.getMonth() + 1)
        .toString()
        .padStart(2, "0")}.${newDate.getFullYear().toString().slice(2)}`;
     
      const size = "normal";
      const amount = [message.querySelector(".amount").textContent.trim().replaceAll(".", ""), 0, 0, 0];
      
      let summary = anomalySums[datePoint] || {
        found: [0, 0, 0, 0, 0],
        losses: {},
        fleet: {},
        type: {},
        adjust: [0, 0, 0],
        fuel: 0,
      };

      anomalies[msgId] = {
          date: newDate,
          loot: [0, 0, 0],
          fleet: {},
        };
      message.classList.add("ogk-anomaly");
      // Parse each loot-row
      const lootRows = message.querySelectorAll(".loot-row");
      lootRows.forEach((lootRow) => {
        // Parse each loot-item
        const lootItems = lootRow.querySelectorAll(".loot-item")
        lootItems.forEach((lootItem => {
            const type = lootItem.querySelector(".loot-name").textContent.trim();
            const amount = lootItem.querySelector(".amount").textContent.trim();

            for (let key = 0; key < 3; key++) {
              const translated = Translator.translate(key, "res");
              if (type == translated) {
                summary.found[key] += parseInt(amount.replaceAll(".", ""));
                anomalies[msgId].loot[key] = parseInt(amount.replaceAll(".", ""));
              }
            }

            for (let key = 202; key < 220; key++) {
              const translated = Translator.translate(key, "tech");              
              if (type == translated) {
                if (!summary.fleet[key]) summary.fleet[key] = 0;
                summary.fleet[key] += parseInt(amount.replaceAll(".", ""));
                if (!anomalies[msgId].fleet[key]) anomalies[msgId].fleet[key] = 0;
                anomalies[msgId].fleet[key] = parseInt(amount.replaceAll(".", ""));
              }
            }

            // Artefact ?
            if (Translator.translate(145, "text") == type) {
                summary.found[4] += parseInt(amount.replaceAll(".", ""));
            }

            // TODO parse the lifeform experience
          })
        );

        // Parse each technology-row (only the first occurence)
        const technologyItem = lootRow.querySelector(".technology-row");
        if (technologyItem) {
          const experience = technologyItem.querySelector(".undermark").textContent.trim().replaceAll("+", "");
          summary.found[3] += parseInt(experience.replaceAll(".", ""));
        }
        
        this.#addStandardUnit(anomalies[msgId], message);

        anomalySums[datePoint] = summary;
        OGIData.anomalies = anomalies;
        OGIData.anomalySums = anomalySums;
      });

      messages.push(message);
    });

    return messages;
  }

  #parseAnomalyMessages() {
    this.#getAnomalyMessages().forEach((message) => {
    });
  }
}

export default AnomalyMessagesAnalyzer;
