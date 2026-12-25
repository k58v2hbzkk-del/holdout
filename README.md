# Holdout

**A fight fund nobody can count.** A group saves money for a long fight, such as a strike or a court case. Members are paid every period. The amount left stays encrypted, so the other side cannot work out how many weeks to wait.

> **Status, 25 December 2026:** [front page](https://k58v2hbzkk-del.github.io/holdout/) · [app](https://k58v2hbzkk-del.github.io/holdout/app/) · [one-minute practice, no wallet](https://k58v2hbzkk-del.github.io/holdout/app/#/try). 55 local tests pass. On 25 December 2026 fund 1 ran on BNB testnet from a phone wallet: create, join, open, an encrypted gift, a vote, a payday, collecting pay, and the private yes/no answer. That was one wallet. Ending a fund with refunds, held gifts and the published proof have so far been run only on a local chain, with four wallets. Not audited. Test networks only.
>
> Live on BNB Smart Chain Testnet at [`0xDF612B06ced87dc34Ac08B86d7566d41Ef79fa5E`](https://testnet.bscscan.com/address/0xDF612B06ced87dc34Ac08B86d7566d41Ef79fa5E). An earlier version without the member list is at [`0x4cfca7aEDAB62C0F13A5A2A83716D6Bb43Bb69fF`](https://testnet.bscscan.com/address/0x4cfca7aEDAB62C0F13A5A2A83716D6Bb43Bb69fF).
>
> The test copy uses short waits so a whole fight can be tried in minutes: paydays can be 60 seconds apart, and the notice before the first fight can be 2 minutes.

## The problem

In 2023 the United Auto Workers' strike fund was public: about $825 million, paying $500 a week. [Analysts told the other side it would last about 12 weeks](https://www.axios.com/2023/08/25/uaw-strike-fund-gm-stellantis-ford). When your savings are public, the other side only has to wait.

A normal onchain fund makes this worse, because anyone can check the balance at any second.

## What it does

- **Give** confidential dollars in one transaction. Only you can read your own total.
- **Or hold it.** Your gift waits in your own pocket until you release it, a little at a time if you like. Do nothing and it stays yours. Take the rest back whenever you want, even in the middle of a fight.
- **Save first, fight later.** Paydays run only after the members vote to start, so nobody can drain the savings early.
- **Every giver gets a way out.** The first vote to start opens a public notice of at least three days. Until it ends, any giver can take back their whole gift. A fake group has to warn everyone before it can touch a cent.
- **Payday** sets everyone's money aside at the same moment. The fund pays all members in full or keeps the money. Nobody gains by being first.
- **Members** learn one thing when they collect: is the next payday covered, yes or no.
- **Show strength, if you want to.** The organiser can, once gifts are locked, privately ask "can we last 6 weeks?" and publish the answer only if it helps. The contract accepts only an answer signed by Zama's key holders, so it cannot be faked.
- **The members run the list, not the organiser.** People join from their own wallet, and the founding list locks before the first gift can arrive, so every giver sees exactly who will be paid. After that, adding or removing anyone needs votes from more than half of the current members. Removing someone cancels all other open votes.
- **Ending** takes a vote of more than half the members. What is left goes back to the givers, in proportion. Being the organiser earns no share.
- **No stuck money.** If no member does anything for 180 days, anyone can end the fund and the givers are refunded.

## What stays encrypted, and who can decrypt it

| Data | Who can decrypt it |
|---|---|
| Amount left in the fund | **Nobody while the fund runs.** Everyone once it has ended, so refunds can be checked |
| What one person gave, and what they still hold back | That person |
| Is the next payday covered? | Members who collected this payday |
| "Can we last N periods?" and the N that was asked | The organiser, once per period. Everyone, if the organiser publishes it |
| Whether a payday really paid | Members, from their own balance |

**Public:** wallet addresses, who gave and when, the member list, pay per member, and the payday schedule.

## Loopholes

[SECURITY.md](SECURITY.md) lists 20 attacks we closed, and 12 limits that remain. The biggest one: money you hand over to the wrong people can be lost, so read the founding list and release a little at a time.

## Run it

```bash
npm install
npm test
```

The tests use Zama's local mock of its network and OpenZeppelin's ERC-7984 token. They play the boss, a spy, a crooked organiser, a fake group and a late giver, and finish with 200 random steps that must account for every dollar.

## Built with

[Zama Protocol](https://docs.zama.org/protocol) on BNB Smart Chain, and [OpenZeppelin Confidential Contracts](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts). Made for the BNB Chain Privacy Hackathon, Zama track.

MIT license.

## The app

`app/` is a small Preact site using [`@zama-fhe/sdk`](https://www.npmjs.com/package/@zama-fhe/sdk). Amounts are encrypted on the user's device, reads come straight from the chain, and there is no server. `npm run build` inside `app/` writes to `docs/app`, which GitHub Pages serves.

To rehearse the whole thing on one computer, with pretend Zama and pretend dollars:

```
npx hardhat node
npx hardhat run scripts/rehearse.ts --network localhost
cd app && npm install && npm run dev
```
