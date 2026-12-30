import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pins from "../upstreams.json" with {type:"json"};
const root = resolve(process.env.RS_SDK ?? "../rs-sdk");
const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),pins["MaxBittker/rs-sdk"]);
assert.equal(git("status","--porcelain","--","sdk","server/vendor/rsmod-pathfinder"),"");
const {BotSDK, chunkMessage} = await import(pathToFileURL(resolve(root,"sdk/index.ts")).href);
const sdk = new BotSDK({botUsername:"offline",autoReconnect:false,autoLaunchBrowser:false});
const cases = [
  ["", 80], ["   tabs\tand  spaces  ", 12], ["the fox ran", 7], ["a b c d", 1],
  ["ABCDE abcdefghi hello", 5], ["12345 6789", 5], ["a".repeat(481), 500],
  ["9".repeat(241), 400], ["A".repeat(478) + "0a", 490],
  ["zzzzzzzzz x y z", 4], ["  old\noak  logs  ", 7], ["oak 🌳", 4],
];
const chunks = cases.map(([text,limit]) => ({text,limit,expected:chunkMessage(text,limit)}));
const messages = [
  {text:"one",sender:"Alice A",type:2,fromSelf:false,tick:15,observationId:17},
  {text:"two",sender:"",type:0,fromSelf:false,tick:15,observationId:17},
  {text:"three",sender:"Me",type:6,fromSelf:true,tick:15,observationId:17},
  {text:"four",sender:"Bob",type:3,fromSelf:false,tick:15,observationId:18},
  {text:"five",sender:"Alice A",type:1,fromSelf:false,tick:1},
];
const history = [];
const text = rows => rows.map(row=>row.text);
for (const batch of [[0,1],[0,1],[0,1,2,3],[],[4],[4]]) {
  sdk.handleMessage(JSON.stringify({type:"sdk_state",state:{gameMessages:batch.map(i=>messages[i])}}));
  history.push([text(sdk.getChat()),text(sdk.getNewChat()),text(sdk.getNewChat()),
    text(sdk.getChat({includeSelf:true,limit:2})),text(sdk.getChatFrom("alice_a")),
    text(sdk.getChat({types:[0]}))]);
}
const actions = [];
sdk.sendAction = async action => {
  actions.push(action);
  return {success:action.message!=="one", message:"test"};
};
sdk.serverMaxMessageLength = 4;
await sdk.say("one two oak", {maxLen:10,delayTicks:2});
await sdk.dm("Bob","one two oak", {delayTicks:0});
const result = {chunks,history,actions};
const file = new URL("./chat.json",import.meta.url);
if (process.argv.includes("--write")) writeFileSync(file,JSON.stringify(result,null,2)+"\n");
assert.deepEqual(result, JSON.parse(readFileSync(file)));
console.log("Chat chunking, history and pacing match the pinned SDK");
