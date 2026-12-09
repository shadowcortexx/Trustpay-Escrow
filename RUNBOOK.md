# TrustPay PowerShell Runbook

This is the project-root guide for setting up VS Code, running the local Ethereum-compatible chain, deploying in Remix, exercising the escrow workflow, and preparing the project submission.

## What is included~ now

This deliverable currently has a Solidity contract and a browser UI served by Node.js. The app uses Ganache for a local test chain. It does **not** currently contain a Streamlit app, `requirements.txt`, or Python/Web3.py integration. Python native packages were blocked by Windows Application Control on the development computer, so the working UI in this project is the Node/browser app described below. The Streamlit commands at the end apply only after a Streamlit app and its dependencies have been added and verified on the target computer.

## 1. Open the project in VS Code

Open PowerShell and run:

```powershell
$Project = 'C:\Users\Dell\Documents\Codex\2026-12-08\i-x20\outputs\TrustPay'
Set-Location $Project
code --install-extension JuanBlanco.solidity
code .
```

In VS Code, open **Terminal → New Terminal**. In that terminal, prepare and compile the project:

```powershell
Set-Location 'C:\Users\Dell\Documents\Codex\2026-12-08\i-x20\outputs\TrustPay'
npm install
npm run compile
npm test
```

`npm test` runs the contract checks on an in-memory Ganache chain. Keep the output as evidence for the submission.

## 2. Start the local chain (PowerShell window 1)

Open a separate PowerShell window and leave it running:

```powershell
Set-Location 'C:\Users\Dell\Documents\Codex\2026-12-08\i-x20\outputs\TrustPay'
npm run node
```

Ganache listens at `http://127.0.0.1:8545`, uses chain ID `31337`, and creates disposable test accounts. Do not use real funds or connect this demo to a public chain.

## 3. Compile and deploy in Remix

Open the official Remix web IDE:

```powershell
Start-Process 'https://app.remix.live'
```

In Remix:

1. Create or open `TrustPay.sol`, then copy in the project’s `contracts/TrustPay.sol` contents.
2. In **Solidity Compiler**, select compiler version **0.8.28** and EVM version **Shanghai**, then compile `TrustPay.sol`.
3. In **Deploy & Run Transactions**, choose **Custom - External HTTP Provider** and enter `http://127.0.0.1:8545`. Confirm Remix shows Ganache accounts. If the provider option is presented as a URL field, use that same URL.
4. Deploy the `TrustPay` contract. Copy the deployed contract address from Remix; it is needed by the browser app.

The old Remix VS Code extension is archived/unavailable in the Marketplace. Use Remix web IDE for this step and VS Code for editing the project files.

## 4. Run the TrustPay browser UI (PowerShell window 2)

Keep the Ganache window open. Open another PowerShell window and run:

```powershell
Set-Location 'C:\Users\Dell\Documents\Codex\2026-12-08\i-x20\outputs\TrustPay'
npm run app
```

Open `http://127.0.0.1:3000` in a browser. Paste the deployed address into **Contract address**, choose **Connect contract**, and select the appropriate Ganache account from the account selector when changing roles.

If the chain was restarted, its in-memory state and deployment are gone. Redeploy in Remix and connect the new contract address. If `TrustPay.sol` changed, run `npm run compile` again before starting or refreshing the app.

## 5. First-phase escrow and smart-contract demonstration

Use three different Ganache accounts for client, freelancer, and arbitrator. They are local test identities, not account registration. The contract requires the arbitrator to be a third party.

### Create and fund a job in Remix

For the `createJob` function, use this sample:

| Remix input | Sample value |
| --- | --- |
| `_title` | `Landing Page` |
| `_freelancer` | Ganache Account 2 address |
| `_arbitrator` | Ganache Account 3 address |
| `_milestoneTitles` | `["UI Design", "Frontend"]` |
| `_milestoneAmounts` | `[1000000000000000000, 2000000000000000000]` |
| **Value** above the function button | `3` with unit `Ether` |

The arrays contain wei amounts: 1 ETH is `1000000000000000000` wei and 2 ETH is `2000000000000000000` wei. The transaction **Value must equal the sum**, 3 ETH. The screenshot’s revert happened because it sent `0 wei`, triggering `Sent ETH must match milestone total`. Click `createJob` only after setting the value and unit.

### Exercise the lifecycle in the browser UI

1. Connect the deployed contract address.
2. Select the client account and create a job with a title, freelancer, arbitrator, and one or more milestones. The app calculates and sends the exact combined escrow amount.
3. Select the freelancer account and submit a deliverable for a pending milestone.
4. Select the client account and approve that submission. Confirm the milestone status and freelancer balance change.
5. For the dispute demonstration, create another job or use a different pending milestone. Raise a dispute as the client or freelancer, then select the arbitrator and choose either **Release to freelancer** or **Refund client**.
6. For the cancellation demonstration, create another job with pending milestones and cancel as the client. Confirm the pending escrow is refunded. A job with a submitted or disputed milestone cannot be cancelled.
7. Capture the job cards, milestone states, escrow amounts, and transaction history as screenshots. For each important step, keep the transaction hash visible or copied into your evidence notes.

## 6. Streamlit commands (conditional)

There is no Streamlit app in this project yet, so `streamlit run ...` cannot run against the current files. Do not use the following until the project contains `streamlit_app.py` and a working dependency file such as `requirements.txt`. Python native wheels were blocked by Application Control on the development computer; if that restriction remains, use the included Node/browser UI above or run the Python app on an approved machine/environment.

After `streamlit_app.py` and `requirements.txt` have been supplied, these are the PowerShell setup/start commands from the project root:

```powershell
Set-Location 'C:\Users\Dell\Documents\Codex\2026-12-08\i-x20\outputs\TrustPay'
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m streamlit run .\streamlit_app.py
```

If PowerShell blocks virtual-environment activation, run the executable directly instead of changing the machine’s execution policy:

```powershell
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m streamlit run .\streamlit_app.py
```

For a Web3.py-based Streamlit UI, its RPC setting must point to the same local Ganache endpoint, `http://127.0.0.1:8545`, and it must use the deployed contract address and matching ABI. Stop Streamlit with `Ctrl+C`; stop Ganache separately with `Ctrl+C` in PowerShell window 1.

## 7. Submission checklist

The proposal describes a working prototype with simulated funds, smart-contract escrow, milestone submission and approval, payment release, transaction history, basic arbitrator dispute handling, and architecture/workflow diagrams. It does not state a required file format, LMS procedure, or named report template, so follow the instructor’s separate submission instructions for those details.

Prepare these items for the project submission:

- The complete TrustPay project source folder, including `contracts/TrustPay.sol`, `scripts/`, `web/`, `tests/`, `package.json`, `package-lock.json`, `README.md`, and this runbook. Do not include `node_modules`; the reviewer can recreate dependencies with `npm install`.
- The proposal document and a final report explaining the problem, objectives, architecture, contract roles, escrow lifecycle, local test setup, implementation, test results, limitations, and conclusion.
- An architecture diagram and workflow diagram (the proposal names diagrams.net for diagrams).
- Screenshots showing successful compilation, deployment on the local chain, job creation with the correct escrow value, milestone submission, client approval and payout, dispute resolution, cancellation/refund, and transaction history.
- Test evidence from `npm test`, plus a short demo recording if the course submission instructions request one.
- A clear note that Ganache uses simulated funds and the prototype makes no real-money transactions.

Before submitting, confirm the screenshots and report match the final code, remove any real credentials or private keys, and verify the instructor’s required filenames, group-member details, submission location, and deadline.
