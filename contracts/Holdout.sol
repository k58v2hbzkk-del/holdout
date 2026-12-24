// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title Holdout: a fight fund nobody can count
/// @notice People give confidential dollars. Members are paid the same amount every period. The amount left
///         is encrypted and no address, including the organiser, is ever allowed to decrypt it.
///         The organiser writes the first list, then it locks. After that only the members can change it.
/// @dev One contract holds many funds. `pool` is the only record of what each fund owns, so one fund can never
///      spend another fund's money. Anything learned from `pool` leaves through exactly two doors:
///      `covered` (members, one yes/no per payday) and `shown` (organiser, one answer per period).
contract Holdout is ZamaMultiChainConfig, IERC7984Receiver {
    uint64 public constant MAX_PAY = 1_000_000e6; // 1M dollars per member per period, 6 decimals
    uint32 public constant MAX_MEMBERS = 10_000;
    uint32 public constant MIN_PERIOD = 60; // short periods exist so the test network can be tried in minutes
    uint32 public constant MAX_PERIOD = 31 days;
    uint256 public constant MAX_BATCH = 100;
    uint256 public constant CLAIM_ROUNDS = 4; // paydays stay claimable for four periods

    // MAX_PAY * MAX_MEMBERS * 255 < 2^64, so a runway check can never overflow.

    struct Fund {
        address organiser;
        address successor; // receives what is left when the members end the fund
        uint64 pay;
        uint64 start;
        uint32 period;
        uint32 memberCount;
        uint32 endVotes;
        uint32 epoch; // goes up on every change to the list, which cancels all other open proposals
        bool open; // founding list locked, gifts allowed
        bool ended;
        string name;
    }

    struct Member {
        uint64 firstRound; // first payday this person can claim, 0 = never a member
        uint64 lastRound; // last payday this person can claim, 0 = still a member
        bool votedEnd;
    }

    /// @dev A change to the member list. Only members decide it.
    struct Proposal {
        address proposer;
        uint32 epoch;
        uint32 votes;
        bool removal;
        bool done;
        address[] who;
    }

    struct Payday {
        uint32 heads;
        uint32 claims;
        bool opened;
        bool swept;
        euint64 share; // the same for everyone: full pay, or zero if the fund could not pay everybody
        ebool covered; // could the fund also pay everybody next time?
    }

    struct Proof {
        uint64 round;
        uint8 periods;
        bool published;
        bool recorded;
        euint8 shown; // periods claimed if true, 0 if false
    }

    IERC7984 public immutable token;
    uint256 public fundCount;

    mapping(uint256 fund => Fund) private _funds;
    mapping(uint256 fund => euint64) private _pool;
    mapping(uint256 fund => mapping(address who => Member)) private _members;
    mapping(uint256 fund => mapping(uint256 round => uint32)) private _joining; // added this period, paid from the next
    mapping(uint256 fund => mapping(uint256 round => Payday)) private _paydays;
    mapping(uint256 fund => mapping(uint256 round => mapping(address who => bool))) public claimed;
    mapping(uint256 fund => mapping(address giver => euint64)) private _given;
    mapping(uint256 fund => Proof) private _proof;
    mapping(uint256 fund => uint256) public proposalCount;
    mapping(uint256 fund => mapping(uint256 proposal => Proposal)) private _proposals;
    mapping(uint256 fund => mapping(uint256 proposal => mapping(address who => bool))) public votedOn;

    event FundCreated(uint256 indexed fund, address indexed organiser, address successor, uint64 pay, uint32 period, string name);
    event MemberAdded(uint256 indexed fund, address indexed who, uint256 firstRound);
    event MemberRemoved(uint256 indexed fund, address indexed who, uint256 lastRound);
    event FundOpened(uint256 indexed fund, uint32 founders);
    event Proposed(uint256 indexed fund, uint256 indexed proposal, address indexed proposer, bool removal, address[] who);
    event Voted(uint256 indexed fund, uint256 indexed proposal, address indexed who, uint32 votes, uint32 voters);
    event Given(uint256 indexed fund, address indexed giver);
    event PaydayOpened(uint256 indexed fund, uint256 indexed round, uint32 heads);
    event Claimed(uint256 indexed fund, uint256 indexed round, address indexed who);
    event Swept(uint256 indexed fund, uint256 indexed round, uint32 unclaimed);
    event ProofChecked(uint256 indexed fund, uint256 indexed round);
    event ProofPublished(uint256 indexed fund, uint256 indexed round);
    event ProofRecorded(uint256 indexed fund, uint256 indexed round, uint8 periods);
    event EndVote(uint256 indexed fund, address indexed who, uint32 votes, uint32 members);
    event FundEnded(uint256 indexed fund, address successor);

    error BadSettings();
    error NoSuchFund();
    error NotOrganiser();
    error NotMember();
    error AlreadyMember();
    error TooManyMembers();
    error NoMembers();
    error AlreadyOpened();
    error NotClaimable();
    error AlreadyClaimed();
    error TooSoon();
    error OncePerPeriod();
    error NothingToPublish();
    error AlreadyVoted();
    error Ended();
    error OnlyToken();
    error AlreadyOpen();
    error NotOpen();
    error BadList();
    error ProposalClosed();

    constructor(IERC7984 token_) {
        token = token_;
    }

    modifier live(uint256 id) {
        if (_funds[id].organiser == address(0)) revert NoSuchFund();
        if (_funds[id].ended) revert Ended();
        _;
    }

    modifier onlyOrganiser(uint256 id) {
        if (msg.sender != _funds[id].organiser) revert NotOrganiser();
        _;
    }

    // ------------------------------------------------------------------ setting up

    function createFund(string calldata name, uint64 pay, uint32 period, address successor) external returns (uint256 id) {
        if (
            pay == 0 || pay > MAX_PAY || period < MIN_PERIOD || period > MAX_PERIOD || successor == address(0)
                || successor == address(this) || bytes(name).length == 0 || bytes(name).length > 80
        ) revert BadSettings();
        id = ++fundCount;
        Fund storage f = _funds[id];
        f.organiser = msg.sender;
        f.successor = successor;
        f.pay = pay;
        f.period = period;
        f.start = uint64(block.timestamp);
        f.name = name;
        _setPool(id, FHE.asEuint64(0));
        emit FundCreated(id, msg.sender, successor, pay, period, name);
    }

    /// @notice Write the founding list. Possible only before the fund opens, and gifts are possible only after,
    ///         so every giver can read the full list first and the organiser cannot touch it afterwards.
    function addFounders(uint256 id, address[] calldata who) external live(id) onlyOrganiser(id) {
        if (_funds[id].open) revert AlreadyOpen();
        _checkAdd(id, who);
        _add(id, who);
    }

    /// @notice Lock the founding list and start taking gifts. From here only the members can change the list.
    function openFund(uint256 id) external live(id) onlyOrganiser(id) {
        Fund storage f = _funds[id];
        if (f.open) revert AlreadyOpen();
        if (f.memberCount == 0) revert NoMembers();
        f.open = true;
        emit FundOpened(id, f.memberCount);
    }

    // ------------------------------------------------------------------ changing the list

    /// @notice Suggest adding or removing people. The organiser may suggest, but only members' votes count.
    /// @param who Addresses in rising order, which rules out duplicates.
    function propose(uint256 id, bool removal, address[] calldata who) external live(id) returns (uint256 pid) {
        Fund storage f = _funds[id];
        if (!f.open) revert NotOpen();
        bool voter = canVote(id, msg.sender);
        if (!voter && msg.sender != f.organiser) revert NotMember();
        if (removal) _checkRemove(id, who);
        else _checkAdd(id, who);
        pid = ++proposalCount[id];
        Proposal storage p = _proposals[id][pid];
        p.proposer = msg.sender;
        p.epoch = f.epoch;
        p.removal = removal;
        p.who = who;
        emit Proposed(id, pid, msg.sender, removal, who);
        if (voter) _vote(id, pid);
    }

    /// @notice Say yes to a proposal. It happens the moment more than half of the members agree.
    function vote(uint256 id, uint256 pid) external live(id) {
        if (!canVote(id, msg.sender)) revert NotMember();
        _vote(id, pid);
    }

    function _vote(uint256 id, uint256 pid) private {
        Fund storage f = _funds[id];
        Proposal storage p = _proposals[id][pid];
        // Any change to the list cancels older proposals, so every counted vote belongs to a current member.
        if (p.proposer == address(0) || p.done || p.epoch != f.epoch) revert ProposalClosed();
        if (votedOn[id][pid][msg.sender]) revert AlreadyVoted();
        votedOn[id][pid][msg.sender] = true;
        p.votes++;
        uint32 voters = votersNow(id);
        emit Voted(id, pid, msg.sender, p.votes, voters);
        if (uint256(p.votes) * 2 > voters) {
            p.done = true;
            f.epoch++;
            if (p.removal) _remove(id, p.who);
            else _add(id, p.who);
        }
    }

    function _checkAdd(uint256 id, address[] memory who) private view {
        _checkList(who);
        if (uint256(_funds[id].memberCount) + who.length > MAX_MEMBERS) revert TooManyMembers();
        for (uint256 i; i < who.length; i++) {
            // One wallet, one membership. A removed wallet cannot come back: its old paydays would be lost.
            if (_members[id][who[i]].firstRound != 0) revert AlreadyMember();
        }
    }

    function _checkRemove(uint256 id, address[] memory who) private view {
        _checkList(who);
        for (uint256 i; i < who.length; i++) {
            Member storage m = _members[id][who[i]];
            if (m.firstRound == 0 || m.lastRound != 0) revert NotMember();
        }
        // Someone who can vote must remain, or the money would be stuck for good.
        uint32 stay = votersNow(id);
        for (uint256 i; i < who.length; i++) if (canVote(id, who[i])) stay--;
        if (stay == 0) revert BadList();
    }

    function _checkList(address[] memory who) private pure {
        if (who.length == 0 || who.length > MAX_BATCH) revert BadList();
        address last;
        for (uint256 i; i < who.length; i++) {
            if (who[i] <= last) revert BadList();
            last = who[i];
        }
    }

    /// @dev New members are paid, and can vote, from the next period.
    function _add(uint256 id, address[] memory who) private {
        uint64 first = uint64(round(id) + 1);
        for (uint256 i; i < who.length; i++) {
            _members[id][who[i]].firstRound = first;
            emit MemberAdded(id, who[i], first);
        }
        _funds[id].memberCount += uint32(who.length);
        _joining[id][first - 1] += uint32(who.length);
    }

    /// @dev A removed member keeps the current payday if it is already open.
    function _remove(uint256 id, address[] memory who) private {
        Fund storage f = _funds[id];
        uint256 r = round(id);
        for (uint256 i; i < who.length; i++) {
            Member storage m = _members[id][who[i]];
            // Someone who never reached their first payday ends with lastRound < firstRound, so they can claim nothing.
            uint64 last = uint64(m.firstRound > r || _paydays[id][r].opened ? r : r - 1);
            m.lastRound = last;
            if (m.firstRound > r) _joining[id][r]--;
            f.memberCount--;
            if (m.votedEnd) f.endVotes--;
            emit MemberRemoved(id, who[i], last);
        }
    }

    // ------------------------------------------------------------------ giving

    /// @notice Give by sending the token here with `abi.encode(fundId)` as data. One transaction, no approval.
    /// @dev Counts what arrived, not what was promised: these tokens move zero instead of failing when the
    ///      sender is short. An ended or unknown fund reverts, so the gift never leaves the giver.
    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata data)
        external
        returns (ebool ok)
    {
        if (msg.sender != address(token)) revert OnlyToken();
        uint256 id = abi.decode(data, (uint256));
        if (_funds[id].organiser == address(0)) revert NoSuchFund();
        if (_funds[id].ended) revert Ended();
        if (!_funds[id].open) revert NotOpen();
        _setPool(id, FHE.add(_pool[id], amount));
        euint64 mine = FHE.isInitialized(_given[id][from]) ? FHE.add(_given[id][from], amount) : amount;
        _given[id][from] = mine;
        FHE.allowThis(mine);
        FHE.allow(mine, from);
        emit Given(id, from);
        ok = FHE.asEbool(true);
        FHE.allowTransient(ok, msg.sender);
    }

    // ------------------------------------------------------------------ paying

    /// @notice Anyone can open the payday, once per period. Everybody's money is set aside at the same moment:
    ///         either the fund pays all members in full or it pays nobody and keeps the money. There is no race.
    function openPayday(uint256 id) external live(id) {
        if (!_funds[id].open) revert NotOpen();
        uint256 r = round(id);
        Payday storage p = _paydays[id][r];
        if (p.opened) revert AlreadyOpened();
        // People added during this period are paid from the next one.
        uint32 heads = votersNow(id);
        if (heads == 0) revert NoMembers();
        uint64 pay = _funds[id].pay;
        uint64 need = pay * heads;

        ebool ok = FHE.ge(_pool[id], need);
        euint64 share = FHE.select(ok, FHE.asEuint64(pay), FHE.asEuint64(0));
        _setPool(id, FHE.sub(_pool[id], FHE.select(ok, FHE.asEuint64(need), FHE.asEuint64(0))));
        ebool covered = FHE.ge(_pool[id], pay * _funds[id].memberCount);
        FHE.allowThis(share);
        FHE.allowThis(covered);

        p.opened = true;
        p.heads = heads;
        p.share = share;
        p.covered = covered;
        emit PaydayOpened(id, r, heads);
    }

    /// @notice Collect your pay. This also lets you read your own yes/no: is the next payday covered?
    function claim(uint256 id, uint256 r) external {
        Payday storage p = _paydays[id][r];
        if (!p.opened || p.swept) revert NotClaimable();
        if (!wasMember(id, msg.sender, r)) revert NotMember();
        if (claimed[id][r][msg.sender]) revert AlreadyClaimed();
        claimed[id][r][msg.sender] = true;
        p.claims++;
        FHE.allow(p.covered, msg.sender);
        FHE.allowTransient(p.share, address(token));
        token.confidentialTransfer(msg.sender, p.share);
        emit Claimed(id, r, msg.sender);
    }

    /// @notice Pay nobody collected goes back into the fund after four periods.
    function sweep(uint256 id, uint256 r) external live(id) {
        Payday storage p = _paydays[id][r];
        if (!p.opened || p.swept) revert NotClaimable();
        if (round(id) <= r + CLAIM_ROUNDS) revert TooSoon();
        p.swept = true;
        uint32 left = p.heads - p.claims;
        if (left != 0) _setPool(id, FHE.add(_pool[id], FHE.mul(p.share, uint64(left))));
        emit Swept(id, r, left);
    }

    // ------------------------------------------------------------------ showing strength

    /// @notice Privately check "can we last this many periods?". The number asked is encrypted too, so a "no"
    ///         stays between the organiser and the fund. Once per period, so it cannot be used to count the money.
    function checkRunway(uint256 id, externalEuint8 periods, bytes calldata inputProof) external live(id) onlyOrganiser(id) {
        Proof storage q = _proof[id];
        uint64 r = uint64(round(id));
        if (q.round == r) revert OncePerPeriod();
        uint32 count = _funds[id].memberCount;
        if (count == 0) revert NoMembers();
        euint8 n = FHE.fromExternal(periods, inputProof);
        euint64 need = FHE.mul(FHE.asEuint64(n), _funds[id].pay * count);
        euint8 shown = FHE.select(FHE.ge(_pool[id], need), n, FHE.asEuint8(0));
        FHE.allowThis(shown);
        FHE.allow(shown, msg.sender);
        _proof[id] = Proof({round: r, periods: 0, published: false, recorded: false, shown: shown});
        emit ProofChecked(id, r);
    }

    /// @notice Show the answer to the world. Cannot be undone.
    function publishRunway(uint256 id) external onlyOrganiser(id) {
        Proof storage q = _proof[id];
        if (q.round == 0 || q.published) revert NothingToPublish();
        q.published = true;
        FHE.makePubliclyDecryptable(q.shown);
        emit ProofPublished(id, q.round);
    }

    /// @notice Anyone can write the opened answer onchain. Only an answer signed by Zama's key holders is accepted.
    function recordRunway(uint256 id, uint8 periods, bytes calldata decryptionProof) external {
        Proof storage q = _proof[id];
        if (!q.published || q.recorded) revert NothingToPublish();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(q.shown);
        FHE.checkSignatures(handles, abi.encode(periods), decryptionProof);
        q.recorded = true;
        q.periods = periods;
        emit ProofRecorded(id, q.round, periods);
    }

    // ------------------------------------------------------------------ ending

    /// @notice Only the members can end the fund, by more than half.
    function voteToEnd(uint256 id) external live(id) {
        if (!canVote(id, msg.sender)) revert NotMember();
        Member storage m = _members[id][msg.sender];
        if (m.votedEnd) revert AlreadyVoted();
        m.votedEnd = true;
        Fund storage f = _funds[id];
        f.endVotes++;
        emit EndVote(id, msg.sender, f.endVotes, f.memberCount);
        if (uint256(f.endVotes) * 2 > f.memberCount) {
            f.ended = true;
            euint64 rest = _pool[id];
            _setPool(id, FHE.asEuint64(0));
            FHE.allowTransient(rest, address(token));
            token.confidentialTransfer(f.successor, rest);
            emit FundEnded(id, f.successor);
        }
    }

    // ------------------------------------------------------------------ reading

    function round(uint256 id) public view returns (uint256) {
        Fund storage f = _funds[id];
        if (f.start == 0) revert NoSuchFund();
        return (block.timestamp - f.start) / f.period + 1;
    }

    function wasMember(uint256 id, address who, uint256 r) public view returns (bool) {
        Member storage m = _members[id][who];
        return m.firstRound != 0 && r >= m.firstRound && (m.lastRound == 0 || r <= m.lastRound);
    }

    /// @notice Current members past their waiting period.
    function canVote(uint256 id, address who) public view returns (bool) {
        Member storage m = _members[id][who];
        return m.firstRound != 0 && m.lastRound == 0 && m.firstRound <= round(id);
    }

    function votersNow(uint256 id) public view returns (uint32) {
        return _funds[id].memberCount - _joining[id][round(id)];
    }

    function getProposal(uint256 id, uint256 pid) external view returns (Proposal memory) {
        return _proposals[id][pid];
    }

    function getFund(uint256 id) external view returns (Fund memory) {
        return _funds[id];
    }

    function getMember(uint256 id, address who) external view returns (Member memory) {
        return _members[id][who];
    }

    function getPayday(uint256 id, uint256 r) external view returns (Payday memory) {
        return _paydays[id][r];
    }

    function getProof(uint256 id) external view returns (Proof memory) {
        return _proof[id];
    }

    /// @notice Your own running total. Only you can decrypt it.
    function givenBy(uint256 id, address who) external view returns (euint64) {
        return _given[id][who];
    }

    /// @notice The encrypted amount left. Public so anyone can check that nobody is allowed to open it.
    function poolOf(uint256 id) external view returns (euint64) {
        return _pool[id];
    }

    // ------------------------------------------------------------------ inside

    function _setPool(uint256 id, euint64 v) private {
        _pool[id] = v;
        FHE.allowThis(v);
    }
}
