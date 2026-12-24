# Holdout

**A fight fund nobody can count.** A group saves money for a long fight, such as a strike or a court case. Members are paid every period. The amount left stays encrypted, so the other side cannot work out how many weeks to wait.

> **Status, 24 December 2026:** contract written, 31 local tests pass. Not deployed yet, no website yet, not audited. Test networks only.

## The problem

In 2023 the United Auto Workers' strike fund was public: about $825 million, paying $500 a week. [Analysts told the other side it would last about 12 weeks](https://www.axios.com/2023/08/25/uaw-strike-fund-gm-stellantis-ford). When your savings are public, the other side only has to wait.

A normal onchain fund makes this worse, because anyone can check the balance at any second.

## What it does

- **Give** confidential dollars in one transaction. Only you can read your own total.
- **Payday** sets everyone's money aside at the same moment. The fund pays all members in full or keeps the money. Nobody gains by being first.
- **Members** learn one thing when they collect: is the next payday covered, yes or no.
- **Show strength, if you want to.** The organiser can privately ask "can we last 6 weeks?" and publish the answer only if it helps. The contract accepts only an answer signed by Zama's key holders, so it cannot be faked.
- **The members run the list, not the organiser.** The founding list locks before the first gift can arrive, so every giver sees exactly who will be paid. After that, adding or removing anyone needs votes from more than half of the current members. Any change cancels all other open votes.
- **Ending** takes a vote of more than half the members. What is left goes to the address named when the fund was created.

## What stays encrypted, and who can decrypt it

| Data | Who can decrypt it |
|---|---|
| Amount left in the fund | **Nobody.** No address is ever given permission |
| What one person gave | That person |
| Is the next payday covered? | Members who collected this payday |
| "Can we last N periods?" and the N that was asked | The organiser, once per period. Everyone, if the organiser publishes it |
| Whether a payday really paid | Members, from their own balance |

**Public:** wallet addresses, who gave and when, the member list, pay per member, and the payday schedule.

## What it does not protect

- Turning ordinary dollars into confidential ones is public. A giver who converts $5,000 and gives straight away can be guessed.
- A group that is crooked from the first day. If more than half of the founding wallets are fake, the votes are fake too. Code cannot tell who owns a wallet, so read the founding list before giving.
- Lost wallets. If half or more of the members lose their keys, no vote can pass, though paydays still run for the rest.
- Total payouts can be estimated from the member list. What came in, and so what is left, cannot be read.
- A member can tell the other side that the next payday is not covered. That is one payday of warning, not a count.
- The organiser learns one yes or no each period, so over many periods they can narrow down how long the money lasts.
- Privacy depends on Zama's network and key holders.

## Run it

```bash
npm install
npm test
```

The tests use Zama's local mock of its network and OpenZeppelin's ERC-7984 token. They include trying to read the balance from every role, lying about strength, giving money that is not there, racing for the last dollars, stealing across funds, a crooked organiser adding fake wallets or throwing honest members out, and 200 random steps that must account for every dollar.

## Built with

[Zama Protocol](https://docs.zama.org/protocol) on BNB Smart Chain, and [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts). Made for the BNB Chain Privacy Hackathon, Zama track.

MIT license.
