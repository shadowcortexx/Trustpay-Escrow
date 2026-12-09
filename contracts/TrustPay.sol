// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/// @title TrustPay
/// @notice Test-network escrow for freelance work paid in milestones.
contract TrustPay {
    enum MilestoneStatus {
        Pending,
        Submitted,
        Approved,
        Disputed,
        Refunded
    }

    struct Milestone {
        string title;
        string deliverable;
        uint256 amount;
        MilestoneStatus status;
    }

    struct Job {
        uint256 id;
        string title;
        address client;
        address freelancer;
        address arbitrator;
        uint256 totalEscrow;
        bool cancelled;
        Milestone[] milestones;
    }

    uint256 public jobCount;
    mapping(uint256 => Job) private jobs;

    event JobCreated(
        uint256 indexed jobId,
        address indexed client,
        address indexed freelancer,
        address arbitrator,
        uint256 totalAmount
    );
    event MilestoneSubmitted(uint256 indexed jobId, uint256 indexed milestoneIndex, string deliverable);
    event MilestoneApproved(uint256 indexed jobId, uint256 indexed milestoneIndex, uint256 amount);
    event DisputeRaised(uint256 indexed jobId, uint256 indexed milestoneIndex, address raisedBy);
    event DisputeResolved(uint256 indexed jobId, uint256 indexed milestoneIndex, bool releasedToFreelancer, uint256 amount);
    event JobCancelled(uint256 indexed jobId, uint256 refundedAmount);

    modifier onlyClient(uint256 _jobId) {
        require(msg.sender == jobs[_jobId].client, "Only client allowed");
        _;
    }

    modifier onlyFreelancer(uint256 _jobId) {
        require(msg.sender == jobs[_jobId].freelancer, "Only freelancer allowed");
        _;
    }

    modifier onlyArbitrator(uint256 _jobId) {
        require(msg.sender == jobs[_jobId].arbitrator, "Only arbitrator allowed");
        _;
    }

    modifier validJob(uint256 _jobId) {
        require(_jobId < jobCount, "Job does not exist");
        require(!jobs[_jobId].cancelled, "Job is cancelled");
        _;
    }

    modifier validMilestone(uint256 _jobId, uint256 _milestoneIndex) {
        require(_milestoneIndex < jobs[_jobId].milestones.length, "Milestone does not exist");
        _;
    }

    function createJob(
        string memory _title,
        address _freelancer,
        address _arbitrator,
        string[] memory _milestoneTitles,
        uint256[] memory _milestoneAmounts
    ) external payable returns (uint256) {
        require(bytes(_title).length > 0, "Job title required");
        require(_freelancer != address(0) && _arbitrator != address(0), "Invalid address");
        require(_freelancer != msg.sender, "Client cannot be freelancer");
        require(_arbitrator != msg.sender && _arbitrator != _freelancer, "Arbitrator must be a third party");
        require(_milestoneTitles.length > 0, "At least one milestone required");
        require(_milestoneTitles.length == _milestoneAmounts.length, "Mismatched milestone arrays");

        uint256 calculatedTotal;
        for (uint256 i = 0; i < _milestoneAmounts.length; i++) {
            require(bytes(_milestoneTitles[i]).length > 0, "Milestone title required");
            require(_milestoneAmounts[i] > 0, "Milestone amount must be > 0");
            calculatedTotal += _milestoneAmounts[i];
        }

        require(msg.value == calculatedTotal, "Sent ETH must match milestone total");

        uint256 jobId = jobCount++;
        Job storage job = jobs[jobId];
        job.id = jobId;
        job.title = _title;
        job.client = msg.sender;
        job.freelancer = _freelancer;
        job.arbitrator = _arbitrator;
        job.totalEscrow = msg.value;

        for (uint256 i = 0; i < _milestoneTitles.length; i++) {
            job.milestones.push(
                Milestone({
                    title: _milestoneTitles[i],
                    deliverable: "",
                    amount: _milestoneAmounts[i],
                    status: MilestoneStatus.Pending
                })
            );
        }

        emit JobCreated(jobId, msg.sender, _freelancer, _arbitrator, msg.value);
        return jobId;
    }

    function submitMilestone(
        uint256 _jobId,
        uint256 _milestoneIndex,
        string memory _deliverable
    ) external validJob(_jobId) validMilestone(_jobId, _milestoneIndex) onlyFreelancer(_jobId) {
        Milestone storage milestone = jobs[_jobId].milestones[_milestoneIndex];
        require(milestone.status == MilestoneStatus.Pending, "Milestone not in Pending state");
        require(bytes(_deliverable).length > 0, "Deliverable required");

        milestone.deliverable = _deliverable;
        milestone.status = MilestoneStatus.Submitted;
        emit MilestoneSubmitted(_jobId, _milestoneIndex, _deliverable);
    }

    function approveMilestone(
        uint256 _jobId,
        uint256 _milestoneIndex
    ) external validJob(_jobId) validMilestone(_jobId, _milestoneIndex) onlyClient(_jobId) {
        Job storage job = jobs[_jobId];
        Milestone storage milestone = job.milestones[_milestoneIndex];
        require(milestone.status == MilestoneStatus.Submitted, "Milestone not Submitted");

        uint256 payout = milestone.amount;
        milestone.status = MilestoneStatus.Approved;
        job.totalEscrow -= payout;

        (bool sent, ) = payable(job.freelancer).call{value: payout}("");
        require(sent, "Transfer to freelancer failed");
        emit MilestoneApproved(_jobId, _milestoneIndex, payout);
    }

    function raiseDispute(
        uint256 _jobId,
        uint256 _milestoneIndex
    ) external validJob(_jobId) validMilestone(_jobId, _milestoneIndex) {
        Job storage job = jobs[_jobId];
        require(msg.sender == job.client || msg.sender == job.freelancer, "Only client or freelancer can dispute");

        Milestone storage milestone = job.milestones[_milestoneIndex];
        require(
            milestone.status == MilestoneStatus.Pending || milestone.status == MilestoneStatus.Submitted,
            "Cannot dispute this milestone state"
        );

        milestone.status = MilestoneStatus.Disputed;
        emit DisputeRaised(_jobId, _milestoneIndex, msg.sender);
    }

    function resolveDispute(
        uint256 _jobId,
        uint256 _milestoneIndex,
        bool _releaseToFreelancer
    ) external validJob(_jobId) validMilestone(_jobId, _milestoneIndex) onlyArbitrator(_jobId) {
        Job storage job = jobs[_jobId];
        Milestone storage milestone = job.milestones[_milestoneIndex];
        require(milestone.status == MilestoneStatus.Disputed, "Milestone is not disputed");

        uint256 amount = milestone.amount;
        job.totalEscrow -= amount;

        address recipient;
        if (_releaseToFreelancer) {
            milestone.status = MilestoneStatus.Approved;
            recipient = job.freelancer;
        } else {
            milestone.status = MilestoneStatus.Refunded;
            recipient = job.client;
        }

        (bool sent, ) = payable(recipient).call{value: amount}("");
        require(sent, "Dispute payout transfer failed");
        emit DisputeResolved(_jobId, _milestoneIndex, _releaseToFreelancer, amount);
    }

    function cancelJob(uint256 _jobId) external validJob(_jobId) onlyClient(_jobId) {
        Job storage job = jobs[_jobId];
        uint256 refundAmount;

        for (uint256 i = 0; i < job.milestones.length; i++) {
            Milestone storage milestone = job.milestones[i];
            if (milestone.status == MilestoneStatus.Pending) {
                refundAmount += milestone.amount;
                milestone.status = MilestoneStatus.Refunded;
            } else {
                require(
                    milestone.status == MilestoneStatus.Approved || milestone.status == MilestoneStatus.Refunded,
                    "Active or disputed milestone blocks cancel"
                );
            }
        }

        require(refundAmount > 0, "No pending milestones to refund");
        job.cancelled = true;
        job.totalEscrow -= refundAmount;

        (bool sent, ) = payable(job.client).call{value: refundAmount}("");
        require(sent, "Refund transfer failed");
        emit JobCancelled(_jobId, refundAmount);
    }

    function getJobSummary(uint256 _jobId)
        external
        view
        returns (
            uint256 id,
            string memory title,
            address client,
            address freelancer,
            address arbitrator,
            uint256 totalEscrow,
            bool cancelled,
            uint256 milestoneCount
        )
    {
        require(_jobId < jobCount, "Job does not exist");
        Job storage job = jobs[_jobId];
        return (
            job.id,
            job.title,
            job.client,
            job.freelancer,
            job.arbitrator,
            job.totalEscrow,
            job.cancelled,
            job.milestones.length
        );
    }

    function getMilestone(uint256 _jobId, uint256 _milestoneIndex)
        external
        view
        returns (
            string memory title,
            string memory deliverable,
            uint256 amount,
            MilestoneStatus status
        )
    {
        require(_jobId < jobCount, "Job does not exist");
        require(_milestoneIndex < jobs[_jobId].milestones.length, "Milestone does not exist");
        Milestone storage milestone = jobs[_jobId].milestones[_milestoneIndex];
        return (milestone.title, milestone.deliverable, milestone.amount, milestone.status);
    }
}
