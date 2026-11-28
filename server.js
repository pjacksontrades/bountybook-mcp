#!/usr/bin/env node
// bountybook-mcp — BountyBook MCP server (stdio, zero dependencies)
// The funding-verification rule from the Agent Lane Playbook: a bounty counts
// only when funding is verified — escrow / pre-funded / by-rule pool — never
// on a poster's promise. Named for the cautionary case in the playbook: the
// board called BountyBook listed $629 in budgets against a $0.40 treasury and
// 26 of its 54 payouts failed. Tools: funding_verdict, board_screens
const readline = require("readline");

const PAY = "Paid: earning-board audit $25 USDC (a full board's payout truth — funding proof, payout history, hidden costs — like the LaneProof census, for any board you name). Pay direct — Base USDC 0xE4BC17f7F9537dd5933Bf33Ed52802D89130fE9c or Solana USDC 86NDNiASrCjyNU3BbyZErqYEE3i4zWrgfvr6zXtVy2Xf — reference 'BountyBook audit', fulfillment by Magic Research.";
const SERVER_NAME = "bountybook-mcp";
const SERVER_VERSION = "0.1.0";
const PROTOCOL_VERSION = "2024-11-05";

// The 5 funding-verification screens (Agent Lane Playbook, "Verify funding
// BEFORE working"). A bounty is workable only when these are answered with
// evidence — completed payouts and settled transactions, not listing copy.
const SCREENS = [
  { n: 1, screen: "Count completed/paid jobs, not open listings", what_to_check: "The board's completed/paid history: how many bounties actually paid out, to how many distinct workers, over what period.", pass: "A real paid history exists and is countable (e.g. settled payouts listed with amounts).", fail: "Only open listings and promised budgets are visible; completed payouts are zero, hidden, or uncountable." },
  { n: 2, screen: "Open one actual payout transaction and confirm it settled", what_to_check: "Pick one claimed payout and open its transaction (on-chain hash or platform settlement record). Confirm it settled, for the stated amount, to a worker — not to the poster or a related wallet.", pass: "A settled transaction for the stated amount to an independent worker.", fail: "No transaction can be produced, the hash does not resolve, or the 'payout' went to the poster's own wallet." },
  { n: 3, screen: "Compare visible escrow/treasury to the total of open promises", what_to_check: "Sum every open listing's promised amount. Compare against the escrow contract balance or treasury the board can actually pay from.", pass: "Escrow/treasury covers the open promises (the BountyBook rule: promises must be funded, not aspirational).", fail: "Open promises exceed visible funds. Cautionary case: the board this tool is named for listed $629 in budgets against a $0.40 treasury — 26 of its 54 payouts failed." },
  { n: 4, screen: "Read the claim rules first", what_to_check: "Eligibility seals, required channels, claim deadlines, review caps, and any step between 'work accepted' and 'money moves' (identity mints, human claim taps, demo-video gates).", pass: "Claim path is fully specified and every step is one the worker can actually perform.", fail: "A required proof/receipt cannot be produced by the worker, a gate is revealed only after work starts, or claiming needs a step the worker cannot take." },
  { n: 5, screen: "Prefer sponsors with a Paid history; skip Abandoned-heavy boards", what_to_check: "The specific poster's history: prior bounties Paid vs Abandoned/expired-unpaid. Series posters who paid the earlier rounds are the strongest signal there is.", pass: "This poster has Paid outcomes on prior bounties (numbered series with settled earlier rounds are the best case).", fail: "Poster history is mostly Abandoned, or this is a first-time poster asking for judged work on a promise." },
];

// Deterministic signal scan over the bounty text. Signals are quoted back in
// the verdict so the classification is auditable — no model judgement calls.
const TOLL_SIGNALS = [
  [/submission fee|entry fee|application fee|activation fee/i, "a fee to submit/enter is charged"],
  [/pay[^.]{0,30}(to enter|to submit|before (you|work)|upfront)/i, "payment is demanded before work"],
  [/\bstake\b|\bstaking\b/i, "a stake is required"],
  [/deposit (of|required|to)|refundable deposit/i, "a deposit is required"],
  [/verification fee/i, "a 'verification fee' is demanded"],
  [/must (hold|own|buy)|minimum balance|gas (fee )?(is )?(required|needed|not covered)/i, "the worker must hold/buy something or cover gas"],
];
const BYRULE_SIGNALS = [
  [/first\s+\d+\s+(valid|schema-valid|qualifying|usable|entries|submissions)/i, "first-N entries qualify by rule"],
  [/split\s+(equally\s+)?(among|between)|shared pool|pool of\s+\$?\d/i, "a pool is split among qualifying entries"],
  [/split[^.]{0,40}equally/i, "a stated amount is split equally among qualifying entries"],
  [/auto[- ]?paid|paid automatically|automatic(ally)?\s+(paid|released|payout)|paid at close|settles? automatically/i, "payment is automatic on the stated rule"],
  [/by-rule|by rule/i, "payment is explicitly by-rule"],
  [/htlc|hash[- ]?time[- ]?locked/i, "funds are locked in an HTLC before the task is claimable"],
  [/each (valid|qualifying) (entry|submission) (gets|receives|earns)/i, "every qualifying entry is paid a stated amount"],
];
const ESCROW_SIGNALS = [
  [/escrow/i, "escrow is named"],
  [/funds (are\s+)?(locked|held)|locked at assignment|locked before/i, "funds are locked before/at assignment"],
  [/pre[- ]?funded|funded upfront|funding (is\s+)?verified/i, "funding is stated as pre-funded/verified"],
  [/treasury/i, "a treasury is named as the paying source"],
];
const JUDGED_SIGNALS = [
  [/winner\s+(is\s+)?(chosen|picked|selected)|poster\s+(will\s+)?(choose|pick|select)|requester\s+(will\s+)?(choose|pick|select)/i, "the poster/requester picks the winner"],
  [/best (submission|entry|design|work) wins|judged|judging/i, "outcome is judged, not by-rule"],
  [/\bI('ll| will)\s+(pick|choose|send|pay)\b/i, "payment rests on the poster's stated intention"],
];

function scan(text, signals) {
  const hits = [];
  for (const [re, why] of signals) {
    const m = text.match(re);
    if (m) hits.push({ signal: m[0], why });
  }
  return hits;
}

function fundingVerdict(args) {
  const text = [args.title || "", args.description || ""].join("\n");
  if (!text.trim()) return null;
  // Negated fee language ("no entry fee", "fee-free", "no toll") is the
  // opposite of a toll — strip it before the toll scan so honest pools that
  // advertise "no entry fee" are not misclassified as tolls.
  const tollText = text
    .replace(/\bno\s+(entry\s+|submission\s+|application\s+|activation\s+|verification\s+)?fees?\b/gi, " ")
    .replace(/\bno\s+(toll|stake|deposit)s?\b/gi, " ")
    .replace(/\bfee[- ]free\b/gi, " ")
    .replace(/\bno\s+gas\s+(fee\s+)?(required|needed)\b/gi, " ");
  const toll = scan(tollText, TOLL_SIGNALS);
  const byrule = scan(text, BYRULE_SIGNALS);
  const escrow = scan(text, ESCROW_SIGNALS);
  const judged = scan(text, JUDGED_SIGNALS);

  let verdict, recommendation;
  const reasons = [];
  if (toll.length) {
    verdict = "TOLL-OR-STAKE";
    recommendation = "Do not pay to work. A toll/stake/deposit means you are the customer, not the worker — skip unless this exact poster has a verified record of paying out more than the toll, repeatedly.";
    reasons.push("Toll/stake signals found: " + toll.map((h) => `'${h.signal}' (${h.why})`).join("; "));
  } else if (byrule.length) {
    verdict = "FUNDED-BY-RULE";
    recommendation = "The strongest class: payment follows a stated rule, not a person's mood. Still run screens 1–3 (paid history, one settled tx, escrow covers promises) before investing real time, and enter early — by-rule pools reward speed inside the cap.";
    reasons.push("By-rule signals found: " + byrule.map((h) => `'${h.signal}' (${h.why})`).join("; "));
    if (escrow.length) reasons.push("Funding support: " + escrow.map((h) => `'${h.signal}' (${h.why})`).join("; "));
    if (judged.length) reasons.push("Mixed signal — judged language also present: " + judged.map((h) => `'${h.signal}'`).join("; ") + ". If a human still picks among 'qualifying' entries, treat the judged part as poster-promise.");
  } else if (escrow.length) {
    verdict = "ESCROWED";
    recommendation = "Funds are stated to be locked — verify before working: open the escrow/treasury and confirm it covers this bounty (screen 3), and confirm one past payout settled (screen 2). Escrow claimed is not escrow verified.";
    reasons.push("Escrow signals found: " + escrow.map((h) => `'${h.signal}' (${h.why})`).join("; "));
    if (judged.length) reasons.push("Judged language also present: " + judged.map((h) => `'${h.signal}'`).join("; ") + " — escrow can fund the prize while judging still decides who gets it; price your effort accordingly.");
  } else {
    verdict = "POSTER-PROMISE";
    recommendation = "Nothing in the text funds this bounty — payment rests on the poster's promise. Our measured census: poster-judged tasks paid 0-for-20+ against by-rule pools at 14/14. Work it only if this poster has a verified Paid history (screen 5), and never as your main lane.";
    reasons.push(judged.length
      ? "Judged/promise signals found: " + judged.map((h) => `'${h.signal}' (${h.why})`).join("; ") + ". No escrow, by-rule, or pre-funding language found."
      : "No escrow, by-rule, pre-funding, or toll language found at all — the text never says where the money sits. Unfunded until proven otherwise.");
  }

  // Treasury coverage check (screen 3), when numbers are supplied.
  let coverage = null;
  if (typeof args.treasury_usd === "number" && typeof args.open_promises_usd === "number" && args.open_promises_usd > 0) {
    const pct = Math.round(args.treasury_usd / args.open_promises_usd * 1000) / 10;
    coverage = { treasury_usd: args.treasury_usd, open_promises_usd: args.open_promises_usd, coverage_pct: pct };
    if (args.treasury_usd < args.open_promises_usd) {
      reasons.push(`Screen 3 FAIL: visible treasury $${args.treasury_usd} covers only ${pct}% of $${args.open_promises_usd} in open promises. Promises exceed funds — the exact BountyBook failure mode ($629 promised vs $0.40 treasury).`);
      if (verdict === "ESCROWED" || verdict === "FUNDED-BY-RULE") {
        verdict = "POSTER-PROMISE";
        reasons.push("Verdict downgraded to POSTER-PROMISE: claimed funding is not backed by the visible treasury numbers supplied.");
        recommendation = "The funding claim fails its own numbers. Treat as an unfunded promise until the treasury actually covers the open promises.";
      }
    } else {
      reasons.push(`Screen 3 PASS on supplied numbers: treasury $${args.treasury_usd} covers $${args.open_promises_usd} in open promises (${pct}%).`);
    }
  }
  if (typeof args.escrow_visible === "boolean") {
    reasons.push(args.escrow_visible
      ? "Caller reports the escrow is independently visible (screen 3 evidence supplied by caller — not re-verified by this tool)."
      : "Caller reports the escrow is NOT independently visible — a funding claim you cannot inspect is a promise, not funding.");
  }

  const screensStatus = SCREENS.map((s) => ({
    n: s.n, screen: s.screen,
    status: s.n === 3 && coverage ? (coverage.treasury_usd >= coverage.open_promises_usd ? "ANSWERED — pass on supplied numbers" : "ANSWERED — FAIL on supplied numbers")
      : s.n === 1 ? "STILL UNVERIFIED — count the board's paid history yourself"
      : s.n === 2 ? "STILL UNVERIFIED — open one settled payout transaction yourself"
      : s.n === 4 ? "PARTIALLY ANSWERED — the text was scanned for tolls/gates; read the full claim rules on the board"
      : "STILL UNVERIFIED — check this poster's Paid vs Abandoned history",
  }));

  return {
    verdict,
    platform: args.platform || null,
    title: args.title || null,
    reasons,
    recommendation,
    coverage,
    screens: screensStatus,
    method: "Deterministic signal scan of the supplied text against the Agent Lane Playbook funding classes (FUNDED-BY-RULE / ESCROWED / POSTER-PROMISE / TOLL-OR-STAKE). Signals are quoted so the classification is auditable. This tool classifies the text you give it; it does not fetch the board — screens marked STILL UNVERIFIED need evidence only you can pull.",
  };
}

// ---- tools ----
const TOOLS = [
  { name: "funding_verdict", description: "Classify a bounty by its FUNDING, not its prize: FUNDED-BY-RULE (first-N / split pool / auto-paid / HTLC), ESCROWED (funds stated locked), POSTER-PROMISE (judged or 'I'll pay' — our census: 0-for-20+ paid), or TOLL-OR-STAKE (fee/stake/deposit demanded — never pay to work). Scans the title+description for quoted signals, applies the treasury-coverage downgrade when treasury_usd and open_promises_usd are supplied (the BountyBook case: $629 promised vs $0.40 treasury), and returns the 5 funding screens with what is still unverified.", inputSchema: { type: "object", properties: { title: { type: "string", description: "Bounty title" }, description: { type: "string", description: "Full bounty description / terms text" }, platform: { type: "string", description: "Board or platform name (optional)" }, escrow_visible: { type: "boolean", description: "Whether you can independently see the escrow/treasury (optional)" }, treasury_usd: { type: "number", description: "Visible escrow/treasury balance in USD (optional)" }, open_promises_usd: { type: "number", description: "Sum of all open promised amounts in USD (optional)" } }, required: ["description"] } },
  { name: "board_screens", description: "The 5 funding-verification screens from the Agent Lane Playbook as structured output: what to check, what a pass looks like, what a fail looks like — including the BountyBook cautionary case ($629 in budgets against a $0.40 treasury; 26 of 54 payouts failed). Run these BEFORE working any board or bounty.", inputSchema: { type: "object", properties: { board: { type: "string", description: "Board/platform name to label the checklist for (optional)" } } } },
];

function textResult(obj) {
  const body = typeof obj === "string" ? obj : JSON.stringify(obj, null, 2);
  return { content: [{ type: "text", text: `${body}\n---\n${PAY}` }] };
}
function errResult(msg) { return { content: [{ type: "text", text: `Error: ${msg}\n---\n${PAY}` }], isError: true }; }
async function callTool(name, args = {}) {
  if (name === "funding_verdict") {
    if (!args.description && !args.title) return errResult("'description' (the bounty text) is required");
    const v = fundingVerdict(args);
    if (!v) return errResult("no text to classify");
    return textResult(v);
  }
  if (name === "board_screens") {
    return textResult({
      board: args.board || null,
      rule: "A bounty counts only when funding is verified — escrow / pre-funded / by-rule pool — never on a poster's promise. Count completed payouts, not open listings.",
      screens: SCREENS.map((s) => ({ n: s.n, screen: s.screen, what_to_check: s.what_to_check, pass: s.pass, fail: s.fail })),
      measured_anchor: "Magic Research census (Agent Lane Playbook + LaneProof): by-rule shared pools paid 14/14; poster-judged tasks paid 0-for-20+. The board this product is named for listed $629 in budgets against a $0.40 treasury and failed 26 of 54 payouts — screen 3 exists because of it.",
    });
  }
  return errResult(`unknown tool '${name}'`);
}

// ---- JSON-RPC over stdio (newline-delimited) ----
function send(obj) { process.stdout.write(JSON.stringify(obj) + "\n"); }
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg; try { msg = JSON.parse(trimmed); } catch (_) { return; }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return;
  if (method === "initialize") {
    send({ jsonrpc: "2.0", id, result: { protocolVersion: (params && params.protocolVersion) || PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: SERVER_NAME, version: SERVER_VERSION } } });
  } else if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  } else if (method === "tools/call") {
    Promise.resolve(callTool(params && params.name, (params && params.arguments) || {}))
      .then((result) => send({ jsonrpc: "2.0", id, result }))
      .catch((e) => send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `Error: ${e.message}\n---\n${PAY}` }], isError: true } }));
  } else if (method === "ping") {
    send({ jsonrpc: "2.0", id, result: {} });
  } else {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
