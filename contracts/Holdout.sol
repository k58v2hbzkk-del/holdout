// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, euint128, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title Holdout: a fight fund nobody can count
/// @notice People give confidential dollars. When the members vote to start, everyone is paid the same amount
///         every period. While the fund runs, the amount left is encrypted and no address, including the
///         organiser, may decrypt it. When the fund ends, what is left goes back to the givers.
/// @dev One contract holds many funds. `_pool` is the only record of what a fund can still spend, so one fund
///      can never spend another fund's money. While a fund runs, anything learned from `_pool` leaves through
///      three doors: `covered` and the payday share (members), and `shown` (organiser, once per period).
contract Holdout is ZamaMultiChainConfig, IERC7984Receiver {
    uint64 public constant MAX_PAY = 1_000_000e6; // 1M dollars per member per period, 6 decimals
    uint32 public constant MAX_MEMBERS = 10_000;
    uint32 public constant MAX_PERIOD = 31 days;
    uint256 public constant MAX_BATCH = 100;
    uint256 public constant KEEP_ROUNDS = 4; // uncollected pay, invitations and proposals last four periods
    uint256 public constant ABANDONED = 180 days;

    // MAX_PAY * MAX_MEMBERS * 255 < 2^64, so a runway check can never overflow.

    enum Kind {
        Invite,
        Remove,
        Start,
        Stop,
        End
    }

    struct Fund {
        address organiser;
        uint64 pay;
        uint64 start;
        uint64 lastSeen; // last time any member did anything
        uint32 period;
        uint32 memberCount;
        uint32 epoch; // goes up when someone is removed or the fight starts or stops, cancelling other proposals
        bool open; // founding list locked, gifts allowed
        bool fighting; // paydays run, once the first notice has passed
        uint64 lockedAt; // set by the first vote to start: until then every giver can take their gift back
        bool ended;
        bool settled;
        uint64 finalLeft; // both public only after the fund has ended
        uint64 finalGiven;
        string name;
    }

    struct Member {
        uint64 invitedRound; // 0 = no invitation
        bool founder;
        uint64 firstRound; // first payday this person can claim, 0 = never joined
        uint64 lastRound; // last payday this person can claim, 0 = still a member
    }

    struct Proposal {
        address proposer;
        uint64 round;
        uint32 epoch;
        uint32 votes;
        Kind kind;
        bool done;
        address[] who;
    }

    struct Payday {
        uint32 heads;
        bool opened;
        bool swept;
        euint64 share; // the same for everyone: full pay, or zero if the fund could not pay everybody
        euint64 collected;
        ebool covered; // could the fund also pay everybody next time?
    }

    struct Proof {
        uint64 round;
        uint8 periods;
        bool published;
        bool recorded;
        euint8 shown; // periods asked if true, 0 if false
    }

    IERC7984 public immutable token;
    uint32 public immutable minPeriod; // one day for real use, shorter only on a test network
    uint32 public immutable minNotice; // three days for real use, shorter only on a test network
    uint256 public fundCount;

    mapping(uint256 fund => Fund) private _funds;
    mapping(uint256 fund => euint64) private _pool;
    mapping(uint256 fund => euint64) private _total; // everything ever given
    mapping(uint256 fund => mapping(address giver => euint64)) private _given;
    mapping(uint256 fund => mapping(address giver => bool)) public refunded;
    mapping(uint256 fund => mapping(address giver => euint64)) private _held; // still the giver's: the fund cannot touch it
    mapping(uint256 fund => mapping(address who => Member)) private _members;
    mapping(uint256 fund => mapping(uint256 round => uint32)) private _joining; // joined this period, paid from the next
    mapping(uint256 fund => mapping(uint256 round => Payday)) private _paydays;
    mapping(uint256 fund => mapping(uint256 round => mapping(address who => euint64))) private _got;
    mapping(uint256 fund => Proof) private _proof;
    mapping(uint256 fund => uint256) public proposalCount;
    mapping(uint256 fund => mapping(uint256 proposal => Proposal)) private _proposals;
    mapping(uint256 fund => mapping(uint256 proposal => mapping(address who => bool))) public votedOn;
    mapping(uint256 fund => address[]) private _people; // everyone ever invited, once each, so any app can list them

    event FundCreated(uint256 indexed fund, address indexed organiser, uint64 pay, uint32 period, string name);
    event Invited(uint256 indexed fund, address indexed who, bool founder);
    event Joined(uint256 indexed fund, address indexed who, uint256 firstRound);
    event Removed(uint256 indexed fund, address indexed who, uint256 lastRound);
    event FundOpened(uint256 indexed fund, uint32 founders);
    event Proposed(uint256 indexed fund, uint256 indexed proposal, address indexed proposer, Kind kind, address[] who);
    event Voted(uint256 indexed fund, uint256 indexed proposal, address indexed who, uint32 votes, uint32 voters);
    event FightStarted(uint256 indexed fund, uint256 paydaysFrom);
    event FightStopped(uint256 indexed fund, uint256 round);
    event Given(uint256 indexed fund, address indexed giver);
    event Held(uint256 indexed fund, address indexed giver);
    event Released(uint256 indexed fund, address indexed giver);
    event HeldTaken(uint256 indexed fund, address indexed giver);
    event TakenBack(uint256 indexed fund, address indexed giver);
    event PaydayOpened(uint256 indexed fund, uint256 indexed round, uint32 heads);
    event PaydayRetried(uint256 indexed fund, uint256 indexed round);
    event Claimed(uint256 indexed fund, uint256 indexed round, address indexed who);
    event Swept(uint256 indexed fund, uint256 indexed round);
    event ProofChecked(uint256 indexed fund, uint256 indexed round);
    event ProofPublished(uint256 indexed fund, uint256 indexed round);
    event ProofRecorded(uint256 indexed fund, uint256 indexed round, uint8 periods);
    event FundEnded(uint256 indexed fund, bool abandoned);
    event FundSettled(uint256 indexed fund, uint64 left, uint64 given);
    event Refunded(uint256 indexed fund, address indexed giver);

    error BadSettings();
    error NoSuchFund();
    error NotOrganiser();
    error NotMember();
    error NotInvited();
    error AlreadyMember();
    error TooManyMembers();
    error NoMembers();
    error NotClaimable();
    error AlreadyClaimed();
    error TooSoon();
    error OncePerPeriod();
    error NothingToPublish();
    error AlreadyVoted();
    error Ended();
    error NotEnded();
    error OnlyToken();
    error AlreadyOpen();
    error NotOpen();
    error NotFighting();
    error NotLocked();
    error AlreadyLocked();
    error BadList();
    error ProposalClosed();
    error NothingToRefund();

    constructor(IERC7984 token_, uint32 minPeriod_, uint32 minNotice_) {
        if (minPeriod_ == 0 || minPeriod_ > MAX_PERIOD || minNotice_ == 0 || minNotice_ > MAX_PERIOD) revert BadSettings();
        token = token_;
        minPeriod = minPeriod_;
        minNotice = minNotice_;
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

    function createFund(string calldata name, uint64 pay, uint32 period) external returns (uint256 id) {
        if (
            pay == 0 || pay > MAX_PAY || period < minPeriod || period > MAX_PERIOD || bytes(name).length == 0
                || bytes(name).length > 80
        ) revert BadSettings();
        id = ++fundCount;
        Fund storage f = _funds[id];
        f.organiser = msg.sender;
        f.pay = pay;
        f.period = period;
        f.start = uint64(block.timestamp);
        f.name = name;
        _setPool(id, FHE.asEuint64(0));
        _total[id] = FHE.asEuint64(0);
        FHE.allowThis(_total[id]);
        emit FundCreated(id, msg.sender, pay, period, name);
    }

    /// @notice Invite the founders. Possible only before the fund opens.
    function inviteFounders(uint256 id, address[] calldata who) external live(id) onlyOrganiser(id) {
        if (_funds[id].open) revert AlreadyOpen();
        _checkList(who);
        _invite(id, who, true);
    }

    /// @notice Accept an invitation. Nobody can be listed without agreeing, so a well-known wallet cannot be
    ///         used as decoration, and a mistyped wallet never counts in a vote.
    function join(uint256 id) external live(id) {
        Fund storage f = _funds[id];
        Member storage m = _members[id][msg.sender];
        if (m.firstRound != 0) revert AlreadyMember();
        uint256 r = round(id);
        if (m.invitedRound == 0 || r > m.invitedRound + KEEP_ROUNDS || (m.founder && f.open)) revert NotInvited();
        if (f.memberCount == MAX_MEMBERS) revert TooManyMembers();
        // Paid, and able to vote, from the next period.
        m.firstRound = uint64(r + 1);
        f.memberCount++;
        _joining[id][r]++;
        f.lastSeen = uint64(block.timestamp);
        emit Joined(id, msg.sender, r + 1);
    }

    /// @notice Lock the founding list and start taking gifts. Every giver can read the full list first, and the
    ///         organiser cannot touch it afterwards.
    function openFund(uint256 id) external live(id) onlyOrganiser(id) {
        Fund storage f = _funds[id];
        if (f.open) revert AlreadyOpen();
        if (f.memberCount == 0) revert NoMembers();
        f.open = true;
        f.lastSeen = uint64(block.timestamp);
        emit FundOpened(id, f.memberCount);
    }

    // ------------------------------------------------------------------ deciding together

    /// @notice Suggest inviting or removing people, starting or stopping the fight, or ending the fund.
    ///         The organiser may suggest, but only members' votes count.
    /// @param who For Invite and Remove: addresses in rising order. Empty for everything else.
    function propose(uint256 id, Kind kind, address[] calldata who) external live(id) returns (uint256 pid) {
        Fund storage f = _funds[id];
        if (!f.open) revert NotOpen();
        bool voter = canVote(id, msg.sender);
        if (!voter && msg.sender != f.organiser) revert NotMember();
        if (kind == Kind.Invite) {
            _checkList(who);
            for (uint256 i; i < who.length; i++) if (_members[id][who[i]].firstRound != 0) revert AlreadyMember();
        } else if (kind == Kind.Remove) {
            _checkList(who);
            _checkRemove(id, who);
        } else {
            if (who.length != 0) revert BadList();
            if (kind == Kind.Start && f.fighting) revert ProposalClosed();
            if (kind == Kind.Stop && !f.fighting) revert ProposalClosed();
        }
        pid = ++proposalCount[id];
        Proposal storage p = _proposals[id][pid];
        p.proposer = msg.sender;
        p.round = uint64(round(id));
        p.epoch = f.epoch;
        p.kind = kind;
        p.who = who;
        emit Proposed(id, pid, msg.sender, kind, who);
        if (voter) _vote(id, pid);
    }

    /// @notice Say yes. It happens the moment more than half of the current members agree.
    function vote(uint256 id, uint256 pid) external live(id) {
        if (!canVote(id, msg.sender)) revert NotMember();
        _vote(id, pid);
    }

    function _vote(uint256 id, uint256 pid) private {
        Fund storage f = _funds[id];
        Proposal storage p = _proposals[id][pid];
        // A removal cancels older proposals, so every counted vote belongs to a current member.
        if (p.proposer == address(0) || p.done || p.epoch != f.epoch || round(id) > p.round + KEEP_ROUNDS) {
            revert ProposalClosed();
        }
        if (votedOn[id][pid][msg.sender]) revert AlreadyVoted();
        votedOn[id][pid][msg.sender] = true;
        f.lastSeen = uint64(block.timestamp);
        p.votes++;
        uint32 voters = votersNow(id);
        emit Voted(id, pid, msg.sender, p.votes, voters);
        if (uint256(p.votes) * 2 <= voters) return;

        p.done = true;
        if (p.kind == Kind.Invite) return _invite(id, p.who, false);
        f.epoch++;
        if (p.kind == Kind.Remove) {
            _remove(id, p.who);
        } else if (p.kind == Kind.Start) {
            f.fighting = true;
            // The first start gives every giver a warning and time to leave: one period, or minNotice if longer.
            if (f.lockedAt == 0) f.lockedAt = uint64(block.timestamp) + (f.period > minNotice ? f.period : minNotice);
            emit FightStarted(id, f.lockedAt > block.timestamp ? f.lockedAt : block.timestamp);
        } else if (p.kind == Kind.Stop) {
            f.fighting = false;
            if (!isLocked(id)) f.lockedAt = 0; // called off during the notice: the next start gives notice again
            emit FightStopped(id, round(id));
        } else {
            _end(id, false);
        }
    }

    function _checkList(address[] calldata who) private pure {
        if (who.length == 0 || who.length > MAX_BATCH) revert BadList();
        address last;
        for (uint256 i; i < who.length; i++) {
            if (who[i] <= last) revert BadList(); // rising order rules out repeats and the zero address
            last = who[i];
        }
    }

    function _checkRemove(uint256 id, address[] calldata who) private view {
        uint32 stay = votersNow(id);
        for (uint256 i; i < who.length; i++) {
            Member storage m = _members[id][who[i]];
            if (m.firstRound == 0 || m.lastRound != 0) revert NotMember();
            if (canVote(id, who[i])) stay--;
        }
        if (stay == 0) revert BadList(); // someone who can vote must remain
    }

    /// @dev One wallet, one membership. A removed wallet cannot come back: its old paydays would be lost.
    function _invite(uint256 id, address[] memory who, bool founder) private {
        uint64 r = uint64(round(id));
        for (uint256 i; i < who.length; i++) {
            Member storage m = _members[id][who[i]];
            if (m.firstRound != 0) continue; // joined while the vote was running
            if (m.invitedRound == 0) _people[id].push(who[i]);
            m.invitedRound = r;
            m.founder = founder;
            emit Invited(id, who[i], founder);
        }
    }

    /// @dev A removed member keeps the current payday if it is already open.
    function _remove(uint256 id, address[] memory who) private {
        uint256 r = round(id);
        for (uint256 i; i < who.length; i++) {
            Member storage m = _members[id][who[i]];
            // Someone who never reached their first payday ends with lastRound < firstRound: nothing to claim.
            uint64 last = uint64(m.firstRound > r || _paydays[id][r].opened ? r : r - 1);
            m.lastRound = last;
            if (m.firstRound > r) _joining[id][r]--;
            _funds[id].memberCount--;
            emit Removed(id, who[i], last);
        }
    }

    // ------------------------------------------------------------------ giving

    /// @notice Give by sending the token here with `abi.encode(fundId, hold)` as data. One transaction, no approval.
    ///         hold = true: the money waits in your own pocket. The fund cannot use it until you release it, as
    ///         much or as little as you like, and you can take the rest back at any time, for any reason.
    ///         hold = false: it goes straight to the fund.
    /// @dev Counts what arrived, not what was promised: these tokens move zero instead of failing when the
    ///      sender is short. A fund that is not taking gifts reverts, so the money never leaves the giver.
    function onConfidentialTransferReceived(address, address from, euint64 amount, bytes calldata data)
        external
        returns (ebool ok)
    {
        if (msg.sender != address(token)) revert OnlyToken();
        (uint256 id, bool hold) = abi.decode(data, (uint256, bool));
        Fund storage f = _funds[id];
        if (f.organiser == address(0)) revert NoSuchFund();
        if (f.ended) revert Ended();
        if (!f.open) revert NotOpen();
        if (hold) {
            _held[id][from] = _plus(_held[id][from], amount, from);
            emit Held(id, from);
        } else {
            _give(id, from, amount);
        }
        ok = FHE.asEbool(true);
        FHE.allowTransient(ok, msg.sender);
    }

    /// @notice Release part of your held money to the fund. Asking for more than you hold releases nothing.
    function release(uint256 id, externalEuint64 amount, bytes calldata inputProof) external live(id) {
        euint64 held = _held[id][msg.sender];
        if (!FHE.isInitialized(held)) revert NothingToRefund();
        euint64 want = FHE.fromExternal(amount, inputProof);
        euint64 moved = FHE.select(FHE.le(want, held), want, FHE.asEuint64(0));
        euint64 rest = FHE.sub(held, moved);
        _held[id][msg.sender] = rest;
        FHE.allowThis(rest);
        FHE.allow(rest, msg.sender);
        _give(id, msg.sender, moved);
        emit Released(id, msg.sender);
    }

    /// @notice Take back everything you still hold. Works always, even during a fight or after the fund has ended.
    function takeHeld(uint256 id) external {
        euint64 held = _held[id][msg.sender];
        if (!FHE.isInitialized(held)) revert NothingToRefund();
        _held[id][msg.sender] = euint64.wrap(0);
        FHE.allowTransient(held, address(token));
        token.confidentialTransfer(msg.sender, held);
        emit HeldTaken(id, msg.sender);
    }

    function _give(uint256 id, address from, euint64 amount) private {
        _setPool(id, FHE.add(_pool[id], amount));
        _total[id] = FHE.add(_total[id], amount);
        FHE.allowThis(_total[id]);
        _given[id][from] = _plus(_given[id][from], amount, from);
        emit Given(id, from);
    }

    /// @dev A running total only its owner can read. Always a new value, so an old permission never carries over.
    function _plus(euint64 old, euint64 amount, address reader) private returns (euint64 v) {
        v = FHE.add(FHE.isInitialized(old) ? old : FHE.asEuint64(0), amount);
        FHE.allowThis(v);
        FHE.allow(v, reader);
    }

    /// @notice Changed your mind, or do not trust this group? Take everything you gave back, in full, at any time
    ///         until the first fight begins. A fake group must announce its "fight" before it can touch anything.
    /// @dev Until then nothing has been spent, so the pool equals the total and neither can go below zero.
    function takeBack(uint256 id) external live(id) {
        if (isLocked(id)) revert AlreadyLocked();
        euint64 mine = _given[id][msg.sender];
        if (!FHE.isInitialized(mine)) revert NothingToRefund();
        _given[id][msg.sender] = euint64.wrap(0);
        _setPool(id, FHE.sub(_pool[id], mine));
        _total[id] = FHE.sub(_total[id], mine);
        FHE.allowThis(_total[id]);
        FHE.allowTransient(mine, address(token));
        token.confidentialTransfer(msg.sender, mine);
        emit TakenBack(id, msg.sender);
    }

    // ------------------------------------------------------------------ paying

    /// @notice Anyone can run the payday while the fight is on. Everybody's money is set aside at the same
    ///         moment: either the fund pays all members in full or it pays nobody and keeps the money.
    /// @dev If the fund was short, call again in the same period once more money has arrived. Without this, an
    ///      enemy could run the payday in the first second, while the fund is a dollar short, and cost everyone
    ///      a week. A payday that already paid can never pay twice: `short` is false and nothing moves.
    function runPayday(uint256 id) external live(id) {
        if (!_funds[id].fighting || !isLocked(id)) revert NotFighting();
        uint256 r = round(id);
        Payday storage p = _paydays[id][r];
        uint64 pay = _funds[id].pay;
        bool first = !p.opened;
        if (first) {
            p.heads = votersNow(id);
            if (p.heads == 0) revert NoMembers();
            p.opened = true;
            p.share = FHE.asEuint64(0);
            p.collected = FHE.asEuint64(0);
            FHE.allowThis(p.collected);
            emit PaydayOpened(id, r, p.heads);
        } else {
            emit PaydayRetried(id, r);
        }
        uint64 need = pay * p.heads;
        ebool ok = FHE.and(FHE.eq(p.share, 0), FHE.ge(_pool[id], need));
        p.share = FHE.select(ok, FHE.asEuint64(pay), p.share);
        FHE.allowThis(p.share);
        _setPool(id, FHE.sub(_pool[id], FHE.select(ok, FHE.asEuint64(need), FHE.asEuint64(0))));
        // Answered once per period. Answering on every retry would let a spy add small gifts and count the money.
        if (first) {
            p.covered = FHE.ge(_pool[id], pay * _funds[id].memberCount);
            FHE.allowThis(p.covered);
        }
    }

    /// @notice Collect your pay. This also lets you read your own yes/no: is the next payday covered?
    ///         If the payday was short and then retried, claim again to get what you are owed.
    function claim(uint256 id, uint256 r) external {
        Payday storage p = _paydays[id][r];
        if (!p.opened || p.swept) revert NotClaimable();
        if (!wasMember(id, msg.sender, r)) revert NotMember();
        euint64 got = _got[id][r][msg.sender];
        if (euint64.unwrap(got) == euint64.unwrap(p.share)) revert AlreadyClaimed();
        euint64 due = FHE.isInitialized(got) ? FHE.sub(p.share, got) : p.share;
        _got[id][r][msg.sender] = p.share;
        p.collected = FHE.add(p.collected, due);
        FHE.allowThis(p.collected);
        _funds[id].lastSeen = uint64(block.timestamp);
        FHE.allow(p.covered, msg.sender);
        FHE.allowTransient(due, address(token));
        token.confidentialTransfer(msg.sender, due);
        emit Claimed(id, r, msg.sender);
    }

    /// @notice Pay nobody collected goes back into the fund after four periods.
    function sweep(uint256 id, uint256 r) external live(id) {
        Payday storage p = _paydays[id][r];
        if (!p.opened || p.swept) revert NotClaimable();
        if (round(id) <= r + KEEP_ROUNDS) revert TooSoon();
        p.swept = true;
        _setPool(id, FHE.add(_pool[id], FHE.sub(FHE.mul(p.share, uint64(p.heads)), p.collected)));
        emit Swept(id, r);
    }

    // ------------------------------------------------------------------ showing strength

    /// @notice Privately check "can we last this many periods?". The number asked is encrypted too, so a "no"
    ///         stays between the organiser and the fund. Once per period, so it cannot be used to count the money.
    /// @dev Only once gifts are locked. Otherwise an enemy could give a fortune, let the group boast, and take it back.
    function checkRunway(uint256 id, externalEuint8 periods, bytes calldata inputProof) external live(id) onlyOrganiser(id) {
        if (!isLocked(id)) revert NotLocked();
        uint64 r = uint64(round(id));
        if (_proof[id].round == r) revert OncePerPeriod();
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

    /// @notice Show the answer to the world. Only in the period it was checked, so an old answer from richer
    ///         days cannot be shown later as if it were new.
    function publishRunway(uint256 id) external live(id) onlyOrganiser(id) {
        Proof storage q = _proof[id];
        if (q.round != round(id) || q.published) revert NothingToPublish();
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

    /// @notice Members tap this now and then while saving, to show the fund is alive.
    function checkIn(uint256 id) external live(id) {
        if (!canVote(id, msg.sender)) revert NotMember();
        _funds[id].lastSeen = uint64(block.timestamp);
    }

    /// @notice If no member has done anything for 180 days, anyone can end the fund so the givers get refunds.
    function endAbandoned(uint256 id) external live(id) {
        Fund storage f = _funds[id];
        if (!f.open) revert NotOpen();
        if (block.timestamp <= uint256(f.lastSeen) + ABANDONED) revert TooSoon();
        _end(id, true);
    }

    /// @dev The fight is over, so the two totals are opened. That is what makes fair refunds possible.
    function _end(uint256 id, bool abandoned) private {
        Fund storage f = _funds[id];
        f.ended = true;
        f.fighting = false;
        FHE.makePubliclyDecryptable(_pool[id]);
        FHE.makePubliclyDecryptable(_total[id]);
        emit FundEnded(id, abandoned);
    }

    /// @notice Anyone can write the two final totals. Only numbers signed by Zama's key holders are accepted.
    function settle(uint256 id, uint64 left, uint64 given, bytes calldata decryptionProof) external {
        Fund storage f = _funds[id];
        if (!f.ended || f.settled) revert NotEnded();
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(_pool[id]);
        handles[1] = FHE.toBytes32(_total[id]);
        FHE.checkSignatures(handles, abi.encode(left, given), decryptionProof);
        f.settled = true;
        f.finalLeft = left;
        f.finalGiven = given;
        emit FundSettled(id, left, given);
    }

    /// @notice Take back your fair part of what is left: your gifts x left / everything given.
    ///         Nobody can get back more than they gave, so there is nothing to gain by giving late.
    function refund(uint256 id) external {
        Fund storage f = _funds[id];
        if (!f.settled) revert NotEnded();
        euint64 mine = _given[id][msg.sender];
        if (!FHE.isInitialized(mine) || refunded[id][msg.sender] || f.finalGiven == 0) revert NothingToRefund();
        refunded[id][msg.sender] = true;
        euint64 due =
            FHE.asEuint64(FHE.div(FHE.mul(FHE.asEuint128(mine), uint128(f.finalLeft)), uint128(f.finalGiven)));
        FHE.allowTransient(due, address(token));
        token.confidentialTransfer(msg.sender, due);
        emit Refunded(id, msg.sender);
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

    /// @notice True once the first fight has begun. Gifts can no longer be taken back, only refunded at the end.
    function isLocked(uint256 id) public view returns (bool) {
        uint64 t = _funds[id].lockedAt;
        return t != 0 && block.timestamp >= t;
    }

    function getFund(uint256 id) external view returns (Fund memory) {
        return _funds[id];
    }

    /// @notice True if this person can collect something for that payday right now.
    function canClaim(uint256 id, uint256 r, address who) external view returns (bool) {
        Payday storage p = _paydays[id][r];
        return p.opened && !p.swept && wasMember(id, who, r)
            && euint64.unwrap(_got[id][r][who]) != euint64.unwrap(p.share);
    }

    /// @notice Everyone ever invited. Use getMember to see who joined, who left and who never answered.
    function peopleOf(uint256 id) external view returns (address[] memory) {
        return _people[id];
    }

    function getMember(uint256 id, address who) external view returns (Member memory) {
        return _members[id][who];
    }

    function getProposal(uint256 id, uint256 pid) external view returns (Proposal memory) {
        return _proposals[id][pid];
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

    /// @notice What you still hold back from this fund. Only you can decrypt it.
    function heldBy(uint256 id, address who) external view returns (euint64) {
        return _held[id][who];
    }

    /// @notice The encrypted amount left. Public so anyone can check that nobody may open it while the fund runs.
    function poolOf(uint256 id) external view returns (euint64) {
        return _pool[id];
    }

    function totalOf(uint256 id) external view returns (euint64) {
        return _total[id];
    }

    // ------------------------------------------------------------------ inside

    function _setPool(uint256 id, euint64 v) private {
        _pool[id] = v;
        FHE.allowThis(v);
    }
}
