// Capture what BotSDK hands to sendAction. No network or browser.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pins from "../upstreams.json" with { type: "json" };

const root = resolve(process.env.RS_SDK ?? "../rs-sdk");
const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding: "utf8"}).trim();
assert.equal(git("rev-parse", "HEAD"), pins["MaxBittker/rs-sdk"]);
assert.equal(git("status", "--porcelain", "--", "sdk", "server/vendor/rsmod-pathfinder"), "");
const {BotSDK} = await import(pathToFileURL(resolve(root, "sdk/index.ts")).href);

const calls = [
  ["sendWait"], ["sendWait", 7], ["sendTalkToNpc", 23], ["sendInteractNpc", 42, 3],
  ["sendInteractPlayer", 20], ["sendInteractPlayer", 9, 3, {approach:false}],
  ["sendClickDialog"], ["clickDialogByText", "More"], ["sendClickComponent", 401],
  ["sendClickComponentWithOption", 721], ["sendAcceptCharacterDesign"], ["sendRandomizeCharacterDesign"],
  ["sendWalk", 3200, 3201], ["sendWalk", 10, 11, false], ["sendUseItem", 7],
  ["sendUseItem", 3, 5, 3322], ["sendUseEquipmentItem", 9], ["sendDropItem", 27],
  ["sendPickup", 30, 50, 995], ["sendInteractLoc", 20, 40, 1276],
  ["sendShopBuy", 4, 10], ["sendShopSell", 6], ["sendCloseShop"], ["sendCloseModal"],
  ["sendSetCombatStyle", 2], ["sendSpecialAttack", false], ["sendUseItemOnItem", 7, 3],
  ["sendUseItemOnLoc", 27, 8, 9, 302], ["sendUseItemOnNpc", 9, 233],
  ["sendSay", "oak \"tree\" \\ test\n\t🌳\u0000"], ["sendPrivateMessage", "Ada", "Hi"],
  ["sendSpellOnNpc", 45, 1152], ["sendSpellOnPlayer", 8, 1152], ["sendSpellOnItem", 1, 1155],
  ["sendSpellOnGroundItem", 41, 52, 995, 1168], ["sendSpellOnLoc", 45, 54, 276, 1152],
  ["sendSetTab", 4], ["sendBankDeposit", 7, -1], ["sendBankWithdraw", 12, 2147483647],
  ["sendGESearch", "Oak logs"], ["sendCountDialog", 97], ["scanNearbyLocs"], ["scanGroundItems", 10],
  ["sendTogglePrayer", 14], ["sendTradeRequest", 42],
];
const sdk = new BotSDK({botUsername:"offline", autoLaunchBrowser:false, autoReconnect:false});
sdk.state = {modalOpen:true, ge:{screen:"catalog"}, shop:{isOpen:false}, bank:{isOpen:false},
  dialog:{isOpen:true, pageId:"p1", options:[{text:"More", index:3, componentId:55}]}};
const packets = [];
sdk.sendAction = async action => {
  packets.push(action);
  return {success:true, message:"Dispatched"};
};
for (const [method, ...args] of calls) {
  const size = packets.length;
  await sdk[method](...args);
  assert.equal(packets.length, size + 1, method);
}
// Two union members have no public sender. Keep them out of upstream captures.
assert.equal(new Set(packets.map(p => p.type)).size, 39);

const trades = [];
for (const method of ["sendOfferItem", "sendRetractItem"]) {
  for (const amount of [-2, -1, 0, 1, 5, 10, 27, 2147483646, 2147483647]) {
    for (const refuseAt of [0, 1, 2]) {
      const sent = [];
      sdk.sendAction = async action => {
        sent.push(action);
        return sent.length === refuseAt ? {success:false, message:"Rejected"} : {success:true, message:"Accepted"};
      };
      const result = await sdk[method](9, amount);
      trades.push({method, amount, refuseAt, sent, success:result.success});
    }
  }
}
const fixture = {packets, trades};
const output = new URL("./wire.json", import.meta.url);
if (process.argv.includes("--write")) writeFileSync(output, JSON.stringify(fixture, null, 2) + "\n");
assert.deepEqual(JSON.parse(JSON.stringify(fixture)), JSON.parse(readFileSync(output)));
console.log(packets.length + " SDK packets and " + trades.length + " trade sequences match upstream");
