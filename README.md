# TrustPay

TrustPay is a class-project prototype for milestone-based freelance escrow. It includes a Solidity contract, a local Ganache test chain, and a browser interface served by Node.js. All currency is simulated on the local chain.

## Features

- Create a freelance job and deposit the sum of its milestone budgets.
- Let the freelancer submit a deliverable for a milestone.
- Let the client approve a submission and pay that milestone.
- Let either party raise a dispute for pending or submitted work; the arbitrator releases that milestone's funds to either party.
- Let the client cancel a job and recover remaining pending milestones when there are no active submissions or disputes.
- Show job status and on-chain contract events.

The local test accounts represent the client, freelancer, and arbitrator. There is no real account registration, marketplace, public-chain deployment, or real-money payment flow.

## Tools

- VS Code with the [Solidity extension](https://marketplace.visualstudio.com/items?itemName=JuanBlanco.solidity).
- The official [Remix web IDE](https://app.remix.live) for the requested compile and deploy workflow.
- Node.js 18 or later, npm, and a modern browser.

The old Remix VS Code extension was archived and removed from the VS Code Marketplace. Use the official Remix web IDE alongside VS Code. Windows application control on this computer blocks Hardhat's native EVM module and Python native wheels used by Web3.py/Streamlit, so the local prototype uses Ganache, browser JavaScript, and Node's built-in HTTP server instead. The project avoids installing native app runtimes.

## Setup

Open this folder in VS Code and install the recommended Solidity extension if prompted. In the VS Code terminal:

```powershell
npm install
npm run compile
```

## Start the chain, deploy, and run the app

1. In one terminal run `npm run node`. Leave it open. This starts Ganache at `http://127.0.0.1:8545` with local test accounts on chain ID 31337.
2. In Remix, import `contracts/TrustPay.sol` and compile with Solidity 0.8.28 and EVM version Shanghai.
3. In **Deploy & Run Transactions**, select **Custom - External HTTP Provider** and enter `http://127.0.0.1:8545`. Confirm you see a Ganache account, then deploy `TrustPay`.
4. In another terminal run `npm run app`, then open `http://127.0.0.1:3000`.
5. Paste the deployed contract address into the app and select **Connect contract**. The address is saved in this browser.

Remix and the app use the same local chain. Restarting Ganache resets the chain and removes deployed contracts; deploy again and reconnect the new address. Run `npm run compile` after contract edits so the app receives the current ABI.

## Tests

```powershell
npm test
```

The tests execute against an in-memory Ganache chain and cover exact escrow deposits, the `0 wei` mismatch, work submission and payout, role restrictions, both dispute outcomes, cancellation, invalid milestone indexes, and distinct client/freelancer/arbitrator accounts.

## Why the Remix transaction reverted

The screenshot shows `createJob` being sent with `0 wei`, while the contract requires `msg.value` to equal all milestone amounts. For milestones of 1 ETH and 2 ETH, Remix must send 3 ETH (or `3000000000000000000` wei). The browser app totals the milestone amounts and sends that exact value automatically.

## Safety boundary

This is a teaching prototype. The app's RPC proxy only forwards to the local Ganache process, and the accounts/balances are disposable test data. Do not fund them with real assets or point Remix at a public chain for this demo.
