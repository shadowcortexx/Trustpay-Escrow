import { Contract, JsonRpcProvider, formatEther, isAddress, parseEther } from "/vendor/ethers.min.js";

const STATUS = ["Pending", "Submitted", "Approved", "Disputed", "Refunded"];
const STATUS_CLASS = ["pending", "submitted", "approved", "disputed", "refunded"];
const EVENT_NAMES = ["JobCreated", "MilestoneSubmitted", "MilestoneApproved", "DisputeRaised", "DisputeResolved", "JobCancelled"];
const provider = new JsonRpcProvider(`${location.origin}/rpc`);
const el = (id) => document.getElementById(id);
const state = { accounts: [], actor: "", contractAddress: localStorage.getItem("trustpay.contract") ?? "", contract: null, abi: null, milestoneRows: 2, toastTimer: null };

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function shortAddress(address) {
  return `${address.slice(0, 8)}…${address.slice(-5)}`;
}

function showToast(message, isError = false) {
  const toast = el("toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 5200);
}

function errorText(error) {
  const candidates = [error?.shortMessage, error?.reason, error?.info?.error?.message, error?.message];
  const detail = candidates.find((candidate) => candidate && !candidate.toLowerCase().includes("missing revert data"));
  return detail ?? "The transaction reverted. Check its roles, milestone state, and escrow amount.";
}

function setConnectedStatus(message, connected) {
  const status = el("network-status");
  status.textContent = message;
  status.parentElement.classList.toggle("connected", connected);
}

function setAccountOptions(select, accounts, excluded = []) {
  const omitted = new Set(excluded.map((address) => address.toLowerCase()));
  const options = accounts.filter((address) => !omitted.has(address.toLowerCase()));
  select.innerHTML = options.map((address) => `<option value="${address}">${shortAddress(address)}</option>`).join("");
  select.disabled = options.length === 0;
  return options;
}

function syncRoleSelects() {
  const freelancerOptions = setAccountOptions(el("freelancer"), state.accounts, [state.actor]);
  const freelancer = freelancerOptions[0] ?? "";
  setAccountOptions(el("arbitrator"), state.accounts, [state.actor, freelancer]);
}

function renderMilestoneInputs() {
  el("milestone-inputs").innerHTML = Array.from({ length: state.milestoneRows }, (_, index) => `
    <div class="milestone-row">
      <input data-milestone-title="${index}" required maxlength="100" aria-label="Milestone ${index + 1} title" placeholder="Milestone ${index + 1}" />
      <input data-milestone-amount="${index}" required inputmode="decimal" aria-label="Milestone ${index + 1} ETH amount" placeholder="0.5" />
      <button class="remove-milestone" type="button" data-remove-milestone="${index}" aria-label="Remove milestone ${index + 1}" ${state.milestoneRows <= 1 ? "disabled" : ""}>×</button>
    </div>`).join("");
  updateDepositPreview();
}

function updateDepositPreview() {
  try {
    let total = 0n;
    for (const input of el("milestone-inputs").querySelectorAll("[data-milestone-amount]")) {
      if (input.value.trim()) total += parseEther(input.value.trim());
    }
    el("deposit-total").textContent = `${formatEther(total)} ETH`;
    el("deposit-total").classList.remove("invalid");
  } catch {
    el("deposit-total").textContent = "Check ETH amount";
    el("deposit-total").classList.add("invalid");
  }
}

function statusPill(status) {
  const index = Number(status);
  return `<span class="status ${STATUS_CLASS[index] ?? "pending"}">${STATUS[index] ?? "Unknown"}</span>`;
}

function actionButton(label, action, jobId, milestoneIndex, style = "button-secondary") {
  return `<button class="button button-small ${style}" data-action="${action}" data-job="${jobId}" data-milestone="${milestoneIndex}">${label}</button>`;
}

function renderMilestone(jobId, milestoneIndex, milestone, roles, cancelled) {
  const [title, deliverable, amount, status] = milestone;
  const titleHtml = escapeHtml(title);
  const stateIndex = Number(status);
  let actions = "";
  if (!cancelled && roles.freelancer && stateIndex === 0) {
    actions += `<div class="action-row"><input id="deliverable-${jobId}-${milestoneIndex}" maxlength="500" placeholder="Deliverable description or link" />${actionButton("Submit work", "submit", jobId, milestoneIndex, "button-primary")}</div>`;
  }
  if (!cancelled && roles.client && stateIndex === 1) {
    actions += `<div class="action-row">${actionButton("Approve & pay", "approve", jobId, milestoneIndex, "button-primary")}${actionButton("Raise dispute", "dispute", jobId, milestoneIndex)}</div>`;
  } else if (!cancelled && roles.client && stateIndex === 0) {
    actions += `<div class="action-row">${actionButton("Raise dispute", "dispute", jobId, milestoneIndex)}</div>`;
  }
  if (!cancelled && roles.freelancer && [0, 1].includes(stateIndex)) {
    actions += `<div class="action-row">${actionButton("Raise dispute", "dispute", jobId, milestoneIndex)}</div>`;
  }
  if (!cancelled && roles.arbitrator && stateIndex === 3) {
    actions += `<div class="action-row">${actionButton("Release to freelancer", "resolve-release", jobId, milestoneIndex, "button-primary")}${actionButton("Refund client", "resolve-refund", jobId, milestoneIndex, "button-danger")}</div>`;
  }
  return `<div class="milestone">
    <div class="milestone-line"><div><span class="milestone-name">${milestoneIndex + 1}. ${titleHtml}</span><span class="milestone-amount">${formatEther(amount)} ETH</span></div>${statusPill(status)}</div>
    ${deliverable ? `<p class="deliverable">Submitted: ${escapeHtml(deliverable)}</p>` : ""}${actions}
  </div>`;
}

async function renderJobs() {
  if (!state.contract) return;
  const target = el("jobs");
  target.innerHTML = `<div class="empty-state">Loading jobs…</div>`;
  try {
    const count = Number(await state.contract.jobCount());
    const jobs = [];
    let openJobs = 0;
    let escrowTotal = 0n;
    let milestoneTotal = 0;
    for (let jobId = count - 1; jobId >= 0; jobId -= 1) {
      const summary = await state.contract.getJobSummary(jobId);
      const [id, title, client, freelancer, arbitrator, escrow, cancelled, milestoneCount] = summary;
      if (!cancelled) openJobs += 1;
      escrowTotal += BigInt(escrow);
      milestoneTotal += Number(milestoneCount);
      const roles = {
        client: client.toLowerCase() === state.actor.toLowerCase(),
        freelancer: freelancer.toLowerCase() === state.actor.toLowerCase(),
        arbitrator: arbitrator.toLowerCase() === state.actor.toLowerCase(),
      };
      const milestones = [];
      const states = [];
      for (let index = 0; index < Number(milestoneCount); index += 1) {
        const milestone = await state.contract.getMilestone(jobId, index);
        milestones.push(renderMilestone(jobId, index, milestone, roles, cancelled));
        states.push(Number(milestone.status));
      }
      const roleLabels = Object.entries(roles).filter(([, matches]) => matches).map(([role]) => role);
      const cancelAllowed = roles.client && !cancelled && states.includes(0) && states.every((status) => [0, 2, 4].includes(status));
      const cancelAction = cancelAllowed ? `<div class="cancel-row">${actionButton("Cancel job & refund pending work", "cancel", jobId, "", "button-danger")}</div>` : "";
      const jobStatus = cancelled ? "CANCELLED" : "ACTIVE";
      jobs.push(`<article class="job-card">
        <div class="job-top"><div class="job-title-line"><h3>#${id} · ${escapeHtml(title)}</h3><span class="job-escrow">${formatEther(escrow)} ETH</span></div>
          <div class="job-meta"><span>${jobStatus}${roleLabels.length ? ` · You are ${roleLabels.join(" / ")}` : ""}</span><span>Client ${shortAddress(client)}</span><span>Freelancer ${shortAddress(freelancer)}</span><span>Arbitrator ${shortAddress(arbitrator)}</span></div>
        </div>${milestones.join("")}${cancelAction}</article>`);
    }
    target.innerHTML = jobs.length ? jobs.join("") : `<div class="empty-state">No jobs yet. Create an escrow job to start the demo.</div>`;
    el("stat-jobs").textContent = String(openJobs);
    el("stat-escrow").textContent = formatEther(escrowTotal);
    el("stat-milestones").textContent = String(milestoneTotal);
  } catch (error) {
    target.innerHTML = `<div class="empty-state">Could not load jobs: ${escapeHtml(errorText(error))}</div>`;
  }
}

function eventDetails(eventName, args) {
  const get = (name, index) => args[name] ?? args[index];
  if (eventName === "JobCreated") return `Client ${shortAddress(get("client", 1))} · Freelancer ${shortAddress(get("freelancer", 2))} · ${formatEther(get("totalAmount", 4))} ETH`;
  if (eventName === "MilestoneSubmitted") return `Milestone ${Number(get("milestoneIndex", 1)) + 1} · ${escapeHtml(get("deliverable", 2))}`;
  if (eventName === "MilestoneApproved") return `Milestone ${Number(get("milestoneIndex", 1)) + 1} paid ${formatEther(get("amount", 2))} ETH`;
  if (eventName === "DisputeRaised") return `Milestone ${Number(get("milestoneIndex", 1)) + 1} · raised by ${shortAddress(get("raisedBy", 2))}`;
  if (eventName === "DisputeResolved") return `Milestone ${Number(get("milestoneIndex", 1)) + 1} · ${get("releasedToFreelancer", 2) ? "released to freelancer" : "refunded to client"} · ${formatEther(get("amount", 3))} ETH`;
  return `Refunded ${formatEther(get("refundedAmount", 1))} ETH`;
}

async function renderHistory() {
  const target = el("history");
  const rows = [];
  try {
    for (const eventName of EVENT_NAMES) {
      const logs = await state.contract.queryFilter(state.contract.filters[eventName](), 0, "latest");
      for (const log of logs) {
        rows.push({
          name: eventName,
          jobId: Number(log.args.jobId ?? log.args[0]),
          details: eventDetails(eventName, log.args),
          block: log.blockNumber,
          hash: log.transactionHash,
        });
      }
    }
    rows.sort((left, right) => right.block - left.block);
    target.innerHTML = rows.length ? rows.slice(0, 100).map((row) => `<tr>
      <td>${escapeHtml(row.name)}</td><td>#${row.jobId}</td><td>${row.details}</td><td>${row.block}</td><td><span class="tx-link" title="${row.hash}">${row.hash.slice(0, 12)}…</span></td>
    </tr>`).join("") : `<tr><td colspan="5" class="empty-state">No TrustPay events recorded yet.</td></tr>`;
  } catch (error) {
    target.innerHTML = `<tr><td colspan="5" class="empty-state">Could not load event history: ${escapeHtml(errorText(error))}</td></tr>`;
  }
}

async function refresh() {
  await Promise.all([renderJobs(), renderHistory()]);
}

async function useContract(address) {
  const cleaned = address.trim();
  if (!isAddress(cleaned)) throw new Error("Enter a valid deployed contract address.");
  const bytecode = await provider.getCode(cleaned);
  if (bytecode === "0x") throw new Error("There is no contract at that address on the local chain.");
  state.contractAddress = cleaned;
  localStorage.setItem("trustpay.contract", cleaned);
  state.contract = new Contract(cleaned, state.abi, provider);
  el("setup-card").hidden = true;
  el("application").hidden = false;
  await refresh();
}

async function connect() {
  try {
    const health = await fetch("/api/health").then((response) => response.json());
    if (!health.chainId) throw new Error(health.error ?? "The local chain is not available.");
    if (health.chainId !== 31337) throw new Error(`Wrong local chain ID ${health.chainId}; expected 31337.`);
    state.accounts = await provider.send("eth_accounts", []);
    if (state.accounts.length < 3) throw new Error("Ganache must provide at least three local test accounts.");
    state.abi = await fetch("/api/artifact").then(async (response) => {
      if (!response.ok) throw new Error("Compile the contract first with `npm run compile`.");
      return (await response.json()).abi;
    });
    state.actor = state.accounts.includes(localStorage.getItem("trustpay.actor")) ? localStorage.getItem("trustpay.actor") : state.accounts[0];
    const actorSelect = el("actor");
    actorSelect.innerHTML = state.accounts.map((address) => `<option value="${address}">${shortAddress(address)}</option>`).join("");
    actorSelect.value = state.actor;
    actorSelect.disabled = false;
    syncRoleSelects();
    el("contract-address").value = state.contractAddress;
    setConnectedStatus("Local Ganache · chain 31337", true);
    if (state.contractAddress) {
      try {
        await useContract(state.contractAddress);
      } catch (error) {
        state.contractAddress = "";
        localStorage.removeItem("trustpay.contract");
        el("contract-address").value = "";
        showToast(errorText(error), true);
      }
    }
  } catch (error) {
    setConnectedStatus("Local chain offline", false);
    showToast(errorText(error), true);
  }
}

async function sendTransaction(makeCall, successMessage) {
  try {
    const signer = await provider.getSigner(state.actor);
    const transaction = await makeCall(state.contract.connect(signer));
    showToast("Transaction sent. Waiting for confirmation…");
    await transaction.wait();
    showToast(successMessage);
    await refresh();
    return true;
  } catch (error) {
    showToast(errorText(error), true);
    return false;
  }
}

el("contract-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await useContract(el("contract-address").value);
    showToast("Connected to TrustPay.");
  } catch (error) {
    showToast(errorText(error), true);
  }
});

el("actor").addEventListener("change", async (event) => {
  state.actor = event.target.value;
  localStorage.setItem("trustpay.actor", state.actor);
  syncRoleSelects();
  await renderJobs();
});

el("freelancer").addEventListener("change", () => {
  setAccountOptions(el("arbitrator"), state.accounts, [state.actor, el("freelancer").value]);
});

el("add-milestone").addEventListener("click", () => {
  if (state.milestoneRows < 10) {
    state.milestoneRows += 1;
    renderMilestoneInputs();
  }
});

el("milestone-inputs").addEventListener("input", updateDepositPreview);
el("milestone-inputs").addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove-milestone]");
  if (remove && state.milestoneRows > 1) {
    state.milestoneRows -= 1;
    renderMilestoneInputs();
  }
});

el("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const titles = [...el("milestone-inputs").querySelectorAll("[data-milestone-title]")].map((input) => input.value.trim());
    const amounts = [...el("milestone-inputs").querySelectorAll("[data-milestone-amount]")].map((input) => parseEther(input.value.trim()));
    if (titles.some((title) => !title)) throw new Error("Enter a title for every milestone.");
    if (amounts.some((amount) => amount <= 0n)) throw new Error("Milestone amounts must be greater than zero.");
    const total = amounts.reduce((sum, amount) => sum + amount, 0n);
    const title = el("job-title").value.trim();
    const freelancer = el("freelancer").value;
    const arbitrator = el("arbitrator").value;
    if (state.actor.toLowerCase() === freelancer.toLowerCase()) throw new Error("Choose a different account as the freelancer.");
    if ([state.actor, freelancer].some((address) => address.toLowerCase() === arbitrator.toLowerCase())) throw new Error("Choose a third account as the arbitrator.");
    const succeeded = await sendTransaction(
      (contract) => contract.createJob(title, freelancer, arbitrator, titles, amounts, { value: total }),
      `Escrow job created with ${formatEther(total)} ETH deposited.`,
    );
    if (succeeded) {
      el("create-form").reset();
      renderMilestoneInputs();
    }
  } catch (error) {
    showToast(errorText(error), true);
  }
});

el("jobs").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]");
  if (!button || button.disabled) return;
  const action = button.dataset.action;
  const jobId = Number(button.dataset.job);
  const milestoneIndex = Number(button.dataset.milestone);
  button.disabled = true;
  if (action === "submit") {
    const deliverable = el(`deliverable-${jobId}-${milestoneIndex}`).value.trim();
    if (!deliverable) {
      button.disabled = false;
      showToast("Enter a deliverable description or link.", true);
      return;
    }
    await sendTransaction((contract) => contract.submitMilestone(jobId, milestoneIndex, deliverable), "Milestone submitted.");
  } else if (action === "approve") {
    await sendTransaction((contract) => contract.approveMilestone(jobId, milestoneIndex), "Milestone approved and paid.");
  } else if (action === "dispute") {
    await sendTransaction((contract) => contract.raiseDispute(jobId, milestoneIndex), "Dispute raised for the arbitrator.");
  } else if (action === "resolve-release") {
    await sendTransaction((contract) => contract.resolveDispute(jobId, milestoneIndex, true), "Dispute resolved: payment released to freelancer.");
  } else if (action === "resolve-refund") {
    await sendTransaction((contract) => contract.resolveDispute(jobId, milestoneIndex, false), "Dispute resolved: client refunded.");
  } else if (action === "cancel") {
    await sendTransaction((contract) => contract.cancelJob(jobId), "Job cancelled and remaining pending escrow refunded.");
  }
  button.disabled = false;
});

renderMilestoneInputs();
connect();
