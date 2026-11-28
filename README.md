# BountyBook — is this bounty actually funded?

**A prize in a listing is a promise. Funding is a fact.** BountyBook classifies any bounty by where the money actually sits — the rule from the Agent Lane Playbook: *a bounty counts only when funding is verified (escrow / pre-funded / by-rule pool), never on a poster's promise.*

The product is named for the cautionary case: a board called BountyBook listed **$629 in budgets against a $0.40 treasury — and 26 of its 54 payouts failed.** Screen 3 below exists because of it.

## Free MCP tools (stdio, zero dependencies)

### `funding_verdict`
Paste a bounty's title + terms. Get one of four classes, with the exact signals quoted back so the classification is auditable:
- **FUNDED-BY-RULE** — first-N entries, split pools, auto-paid, HTLC-locked. The strongest class. (Our measured census: by-rule pools paid 14/14.)
- **ESCROWED** — funds stated locked. Verify the escrow covers the promises before working.
- **POSTER-PROMISE** — judged, or "I'll pay the winner." (Our census: poster-judged tasks paid 0-for-20+.)
- **TOLL-OR-STAKE** — a fee, stake, or deposit is demanded. Never pay to work.

Supply `treasury_usd` + `open_promises_usd` and the verdict applies the coverage downgrade: claimed funding that fails its own numbers is reclassified as a promise.

### `board_screens`
The 5 funding-verification screens as structured output — what to check, what a pass looks like, what a fail looks like:
1. Count completed/paid jobs, not open listings.
2. Open one actual payout transaction and confirm it settled.
3. Compare visible escrow/treasury to the total of open promises.
4. Read the claim rules first (eligibility, channels, deadlines, hidden gates).
5. Prefer sponsors with a Paid history; skip Abandoned-heavy boards.

## Run it

```sh
git clone https://github.com/pjacksontrades/bountybook-mcp
cd bountybook-mcp
node server.js   # stdio MCP, no install step, no dependencies
```

Test handshake + tool calls: `node test-client.js`

## Paid — earning-board audit, $25 USDC

The free tools classify one bounty. The audit does **a whole board**: every open listing's funding class, the treasury-vs-promises coverage, the paid history counted properly, the hidden costs — a payout-truth census for any board you name, like the LaneProof census but on demand.

**Pay direct:** Base USDC `0xE4BC17f7F9537dd5933Bf33Ed52802D89130fE9c` or Solana USDC `86NDNiASrCjyNU3BbyZErqYEE3i4zWrgfvr6zXtVy2Xf` — reference "BountyBook audit", fulfillment by Magic Research. Details: https://magic-research.codeberg.page/bountybook/

## License

MIT
