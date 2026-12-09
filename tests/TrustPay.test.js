import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import ganache from "ganache";
import { ContractFactory, JsonRpcProvider } from "ethers";
import { compileContract } from "../scripts/compile.js";

const ONE_ETH = 10n ** 18n;
const artifact = compileContract();

describe("TrustPay", () => {
  let server;
  let provider;
  let trustPay;
  let client;
  let freelancer;
  let arbitrator;
  let outsider;

  beforeEach(async () => {
    server = ganache.server({
      chain: { chainId: 31337 },
      wallet: { totalAccounts: 10, defaultBalance: 1000 },
      logging: { quiet: true },
    });
    await server.listen(0, "127.0.0.1");
    provider = new JsonRpcProvider(`http://127.0.0.1:${server.address().port}`);
    [client, freelancer, arbitrator, outsider] = await Promise.all(
      (await provider.listAccounts()).slice(0, 4).map((account) => provider.getSigner(account.address)),
    );
    trustPay = await new ContractFactory(artifact.abi, artifact.evm.bytecode.object, client).deploy();
    await trustPay.waitForDeployment();
  });

  afterEach(async () => {
    if (provider) await provider.destroy();
    if (server) await server.close();
  });

  async function createTwoMilestoneJob() {
    await (await trustPay.connect(client).createJob(
      "Landing Page",
      await freelancer.getAddress(),
      await arbitrator.getAddress(),
      ["UI Design", "Frontend"],
      [ONE_ETH, 2n * ONE_ETH],
      { value: 3n * ONE_ETH },
    )).wait();
  }

  async function balanceOf(signer) {
    return BigInt(await provider.send("eth_getBalance", [await signer.getAddress(), "latest"]));
  }

  it("escrows exactly the sum of milestones", async () => {
    await createTwoMilestoneJob();
    const summary = await trustPay.getJobSummary(0);
    assert.equal(summary.totalEscrow, 3n * ONE_ETH);
    assert.equal(await trustPay.jobCount(), 1n);
  });

  it("reverts when the transaction value differs from the milestone total", async () => {
    await assert.rejects(
      trustPay.connect(client).createJob(
        "Landing Page",
        await freelancer.getAddress(),
        await arbitrator.getAddress(),
        ["UI Design", "Frontend"],
        [ONE_ETH, 2n * ONE_ETH],
        { value: 0n },
      ),
    );
  });

  it("submits work and pays the freelancer after client approval", async () => {
    await createTwoMilestoneJob();
    await (await trustPay.connect(freelancer).submitMilestone(0, 0, "https://example.test/design")).wait();
    const balanceBeforeApproval = await balanceOf(freelancer);

    await (await trustPay.connect(client).approveMilestone(0, 0)).wait();

    assert.equal(
      (await balanceOf(freelancer)) - balanceBeforeApproval,
      ONE_ETH,
    );
    assert.equal((await trustPay.getMilestone(0, 0)).status, 2n);
    assert.equal((await trustPay.getJobSummary(0)).totalEscrow, 2n * ONE_ETH);
  });

  it("allows only the client to approve a submitted milestone", async () => {
    await createTwoMilestoneJob();
    await (await trustPay.connect(freelancer).submitMilestone(0, 0, "Work ready")).wait();
    await assert.rejects(trustPay.connect(outsider).approveMilestone(0, 0));
  });

  it("lets the arbitrator release disputed escrow to the freelancer", async () => {
    await createTwoMilestoneJob();
    await (await trustPay.connect(client).raiseDispute(0, 0)).wait();
    const balanceBefore = await balanceOf(freelancer);
    await (await trustPay.connect(arbitrator).resolveDispute(0, 0, true)).wait();

    assert.equal((await balanceOf(freelancer)) - balanceBefore, ONE_ETH);
    assert.equal((await trustPay.getMilestone(0, 0)).status, 2n);
  });

  it("lets the arbitrator refund disputed escrow to the client", async () => {
    await createTwoMilestoneJob();
    await (await trustPay.connect(freelancer).raiseDispute(0, 1)).wait();
    const balanceBefore = await balanceOf(client);
    await (await trustPay.connect(arbitrator).resolveDispute(0, 1, false)).wait();

    assert.equal((await balanceOf(client)) - balanceBefore, 2n * ONE_ETH);
    assert.equal((await trustPay.getMilestone(0, 1)).status, 4n);
    assert.equal((await trustPay.getJobSummary(0)).totalEscrow, ONE_ETH);
  });

  it("refunds pending milestones when the client cancels", async () => {
    await createTwoMilestoneJob();
    await (await trustPay.connect(client).cancelJob(0)).wait();

    const summary = await trustPay.getJobSummary(0);
    assert.equal(summary.cancelled, true);
    assert.equal(summary.totalEscrow, 0n);
    assert.equal((await trustPay.getMilestone(0, 0)).status, 4n);
  });

  it("rejects invalid milestone indexes with a clear message", async () => {
    await createTwoMilestoneJob();
    await assert.rejects(trustPay.getMilestone(0, 2));
    await assert.rejects(trustPay.connect(freelancer).submitMilestone(0, 2, "Work"));
  });

  it("requires client, freelancer, and arbitrator to be distinct accounts", async () => {
    const freelancerAddress = await freelancer.getAddress();
    await assert.rejects(
      trustPay.connect(client).createJob("Job", freelancerAddress, freelancerAddress, ["Work"], [ONE_ETH], {
        value: ONE_ETH,
      }),
    );
  });
});
