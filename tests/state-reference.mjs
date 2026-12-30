// Compare normalised projections, keeping sparse slot numbers and zero XP.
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
const load = name => import(pathToFileURL(resolve(root, "sdk", name)).href);
const {BotSDK} = await load("index.ts");
const {BotActions} = await load("actions.ts");
const sdk = new BotSDK({botUsername:"offline", autoLaunchBrowser:false, autoReconnect:false});
const actions = new BotActions(sdk);
const item = (slot, name, count) => ({slot, name, count});
const skill = (name, experience, baseLevel, level) => ({name, experience, baseLevel, level});
const npc = (index, name, reachable) => ({index, name, reachable});
const full = {
  inventory:[item(27, "Oak logs", 2), item(7, "Logs", 3), item(12, "Logs", 99)],
  equipment:[item(4, "Chainmail", 1)], bank:{isOpen:true,items:[item(300, "Logs", 939)]},
  skills:[skill("Hitpoints", 0, 10, 4), skill("Mining", 12000, 25, 30)],
  nearbyNpcs:[npc(7, "Man", false), npc(3, "Guardsman", true), npc(45, "Woman", true)],
  nearbyLocs:[{id:7, x:1, z:2}, {id:8, x:1, z:3}],
  prayers:{activePrayers:[true,false,true]}, dialog:{isOpen:true}, player:{x:1,z:2}, tick:10
};
const projections = [];
for (const snapshot of [null, full, {...full, bank:{...full.bank, isOpen:false}}]) {
  sdk.state = snapshot;
  projections.push([
    sdk.getInventory().length, sdk.getInventoryItem(0)?.slot, sdk.getInventoryItem(7)?.count,
    sdk.findInventoryItem("LOGS")?.slot, sdk.countInventoryItems("Logs"),
    sdk.getEquipment().length, sdk.getEquipmentItem(4)?.count, sdk.findEquipmentItem("chain")?.slot,
    sdk.getBankItems().length, sdk.isBankOpen(), sdk.getBankItem(300)?.count, sdk.findBankItem("LOG")?.slot,
    sdk.getSkills().length, sdk.getSkill(" HP ")?.baseLevel, sdk.getSkillXp("hitpoint"),
    sdk.getSkillXp("MINING"), sdk.getSkillXp("unknown"),
    sdk.getNearbyNpcs().length, sdk.getNearbyNpc(7)?.index, sdk.findNearbyNpc("Man")?.index,
    sdk.findNearbyNpc("^Man$", {reachable:true})?.index,
    sdk.getNearbyLocs().length, sdk.getNearbyLoc(1,2,7)?.id, sdk.getNearbyLoc(1,3,7)?.id,
    sdk.isPrayerActive(2), sdk.isPrayerActive(5), sdk.isPrayerActive(0)
  ]);
}

// Intercept only the subscription. Immediate predicate checks run upstream.
const waits = [];
async function observe(start, method, args, updates) {
  sdk.state = start;
  const timeouts = [];
  let consumed = 0;
  sdk.waitForObservation = async (predicate, timeout) => {
    timeouts.push(timeout);
    while (consumed < updates.length) {
      sdk.state = updates[consumed++];
      if (predicate(sdk.state)) return sdk.state;
    }
    throw new Error("deadline");
  };
  let result;
  try {
    const value = method === "waitForTicks" ? await sdk[method](...args) : await actions[method](...args);
    result = value?.slot ?? value?.tick ?? value?.baseLevel ?? "ok";
  } catch (e) { result = e.message; }
  waits.push({method, consumed, timeouts, result});
}
await observe(full, "waitForTicks", [0], []);
await observe(full, "waitForTicks", [2], [{tick:10}, {tick:11}, {tick:12}]);
await observe(full, "waitForTicks", [1], [{tick:10}]);
await observe(null, "waitForTicks", [1], []);
await observe(full, "waitForSkillLevel", ["Mining", 26], [full, {skills:[skill("Mining",12500,26,26)]}]);
await observe(full, "waitForInventoryItem", ["logs"], []);
await observe(full, "waitForDialogClose", [], [full, {dialog:{isOpen:false}}]);
await observe(full, "waitForIdle", [], [{player:null}, {player:{x:2,z:2}}, full]);
await observe(full, "waitForIdle", [], [full]);
await observe(null, "waitForIdle", [], []);
const data = {projections, waits};
const file = new URL("./state.json", import.meta.url);
if (process.argv.includes("--write")) writeFileSync(file, JSON.stringify(data, null, 2)+"\n");
assert.deepEqual(JSON.parse(JSON.stringify(data)), JSON.parse(readFileSync(file)));
console.log("State projections and 10 virtual waits match BotSDK and BotActions");
