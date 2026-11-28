#!/usr/bin/env node
// Minimal stdio test client: initialize -> tools/list -> tools/call
// Classification cases are modeled on real board language we have worked:
// by-rule TaskMarket pools, escrowed PR bounties, judged design contests,
// and a QuantumGlowStalker-style "verification fee" toll.
const { spawn } = require("child_process");
const path = require("path");

const child = spawn("node", [path.join(__dirname, "server.js")], { stdio: ["pipe", "pipe", "inherit"] });
let buf = "";
const pending = new Map();
child.stdout.on("data", (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  }
});
function send(obj) { child.stdin.write(JSON.stringify(obj) + "\n"); }
function request(obj) { return new Promise((res) => { pending.set(obj.id, res); send(obj); }); }
let nextId = 1;
async function call(name, args) {
  const r = await request({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } });
  return JSON.parse(r.result.content[0].text.split("\n---\n")[0]);
}
let failures = 0;
function expect(label, cond) { console.log((cond ? "PASS" : "FAIL") + ": " + label); if (!cond) failures++; }

(async () => {
  const init = await request({ jsonrpc: "2.0", id: nextId++, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "bountybook-test-client", version: "0.1.0" } } });
  console.log("INIT OK:", JSON.stringify(init.result.serverInfo));
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const list = await request({ jsonrpc: "2.0", id: nextId++, method: "tools/list", params: {} });
  console.log("TOOLS:", list.result.tools.map((t) => t.name).join(", "));
  expect("two tools listed", list.result.tools.length === 2);

  let r = await call("funding_verdict", { title: "Through the Fog — survey round", description: "First 10 schema-valid entries from distinct wallets split 5.00 OUSD equally, paid automatically at close. No entry fee, no toll.", platform: "TaskMarket" });
  expect("by-rule pool -> FUNDED-BY-RULE", r.verdict === "FUNDED-BY-RULE");
  expect("by-rule verdict quotes its signals", r.reasons.join(" ").includes("first-N entries qualify by rule"));

  r = await call("funding_verdict", { description: "Fix the flaky test suite. The reward is held in escrow and released to the worker when the maintainer merges the PR." });
  expect("escrowed PR bounty -> ESCROWED", r.verdict === "ESCROWED");

  r = await call("funding_verdict", { description: "Design a logo for my project. I'll pick my favorite submission and send the winner $50 next week." });
  expect("poster picks winner, pays later -> POSTER-PROMISE", r.verdict === "POSTER-PROMISE");

  r = await call("funding_verdict", { description: "Great opportunity! To enter, pay a 0.1 OUSD verification fee to the poster wallet, then submit your work." });
  expect("verification fee -> TOLL-OR-STAKE (toll outranks everything)", r.verdict === "TOLL-OR-STAKE");

  r = await call("funding_verdict", { description: "Stake 5 USDC to claim this task; stake is returned on approval.", title: "Data labeling" });
  expect("stake requirement -> TOLL-OR-STAKE", r.verdict === "TOLL-OR-STAKE");

  r = await call("funding_verdict", { description: "Reward held in escrow, paid on merge.", treasury_usd: 0.40, open_promises_usd: 629 });
  expect("escrow claim + treasury $0.40 vs $629 promises -> downgraded POSTER-PROMISE", r.verdict === "POSTER-PROMISE" && r.reasons.join(" ").includes("Screen 3 FAIL"));

  r = await call("funding_verdict", { description: "Reward held in escrow, paid on merge.", treasury_usd: 5000, open_promises_usd: 629 });
  expect("escrow + covering treasury -> stays ESCROWED with screen 3 pass", r.verdict === "ESCROWED" && r.reasons.join(" ").includes("Screen 3 PASS"));

  r = await call("funding_verdict", { description: "Write a haiku about autumn. $5 prize." });
  expect("no funding language at all -> POSTER-PROMISE with absence reason", r.verdict === "POSTER-PROMISE" && r.reasons.join(" ").includes("never says where the money sits"));

  r = await call("board_screens", { board: "TaskMarket" });
  expect("board_screens returns the 5 playbook screens", r.screens.length === 5 && r.screens[2].screen.includes("escrow/treasury"));
  expect("board_screens carries the BountyBook cautionary numbers", r.measured_anchor.includes("$629") && r.measured_anchor.includes("$0.40"));

  child.stdin.end();
  console.log(failures === 0 ? "ALL TESTS PASSED" : `${failures} TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
