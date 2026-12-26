# Holdout

**A group wallet with a hidden balance.** Backers put money in, members vote, and everyone is paid in full or nobody is. What each person gave and what is left stay encrypted, even from the person running it. Members privately learn one thing: is the next payday covered?

It is for groups that share money and pay people: a DAO paying its core team, a small startup, a community paying its moderators, or a group in a long strike or court case.

> **Status, 26 December 2026:** [front page](https://k58v2hbzkk-del.github.io/holdout/) · [app](https://k58v2hbzkk-del.github.io/holdout/app/) · [one-minute practice, no wallet](https://k58v2hbzkk-del.github.io/holdout/app/#/try) · [**check it yourself**](https://k58v2hbzkk-del.github.io/holdout/app/#/judges). 55 local tests pass. On 25 December 2026 [fund 1](https://k58v2hbzkk-del.github.io/holdout/app/#/f/1) ran from start to finish on BNB testnet from a phone wallet: create, join, open, an encrypted gift, a vote, a payday, collecting pay, the private yes/no answer, a held gift released in part and the rest taken back, the published proof of strength, ending the fund, the signed totals and the refund. $2,100 went in, $500 was paid out and $1,600 came back. That was one wallet. On 26 December 2026 [fund 3](https://k58v2hbzkk-del.github.io/holdout/app/#/f/3) ran the same way with five wallets, one giver among them: all five joined, three of five votes started the paydays, one payday paid all five $100 each, three votes ended the fund, and the giver took back what was left. This was a test run by the builder from one phone, so it shows that a group works, not that people use it yet. Not audited. Test networks only.
>
> Live on BNB Smart Chain Testnet at [`0xDF612B06ced87dc34Ac08B86d7566d41Ef79fa5E`](https://testnet.bscscan.com/address/0xDF612B06ced87dc34Ac08B86d7566d41Ef79fa5E). An earlier version without the member list is at [`0x4cfca7aEDAB62C0F13A5A2A83716D6Bb43Bb69fF`](https://testnet.bscscan.com/address/0x4cfca7aEDAB62C0F13A5A2A83716D6Bb43Bb69fF).
>
> The test copy uses short waits so a whole fight can be tried in minutes: paydays can be 60 seconds apart, and the notice before the first fight can be 2 minutes.

## Check it yourself

| Zama track asks for | Where to check it |
|---|---|
| A real use | [The problem](#the-problem), then [one minute of practice](https://k58v2hbzkk-del.github.io/holdout/app/#/try). No wallet |
| What stays hidden, and who can open it | [Read live from Zama's permission list](https://k58v2hbzkk-del.github.io/holdout/app/#/judges), and [the table below](#what-stays-encrypted-and-who-can-decrypt-it) |
| It works end to end | [A list the contract fills in by itself](https://k58v2hbzkk-del.github.io/holdout/app/#/judges). Steps that have not run on testnet say so |
| Is it ready for real money? | Not yet. [20 attacks closed, 12 limits left](SECURITY.md), 55 tests, no audit. [What has to happen first](#path-to-mainnet) |

**The live code is this code.** [Sourcify](https://repo.sourcify.dev/97/0xDF612B06ced87dc34Ac08B86d7566d41Ef79fa5E) rebuilt the contract from this source on 25 December 2026 and reported an exact match. After `npx hardhat build`, `node scripts/make-source.mjs` checks that `contracts/Holdout.sol` compiles to exactly the bytes in the [deploy page](docs/deploy.html) that put the live contract on testnet. It stops with an error if they differ.

<details>
<summary><b>45 real transactions from 25 and 26 December 2026</b></summary>

Funds 1 and 2 used one wallet. Fund 3 used five, in a test run by the builder. BNB testnet, times in UTC (day, then time).

| When | Fund | What happened | Transaction |
|---|---|---|---|
| 25 11:40 | 1 | Fund started | [`0x67642d1b…`](https://testnet.bscscan.com/tx/0x67642d1b161f3d1dfef53237a3a8100163dc793baf8415958600004ccaf1146a) |
| 25 11:40 | 1 | Member invited | [`0x511a34af…`](https://testnet.bscscan.com/tx/0x511a34af34b340a1c8e56d1b003c42ab5f68c6ca15b68bbd968d5bafec85d7b4) |
| 25 11:40 | 1 | Member joined | [`0x46059551…`](https://testnet.bscscan.com/tx/0x46059551c44299d5a3a40878decf9d9c42185231d7e6bfc9171d526101c8aa11) |
| 25 11:43 | 1 | Member list locked | [`0x457f298c…`](https://testnet.bscscan.com/tx/0x457f298c1af4ad8772df2f1460815f7b3b77f97b4019e58f7caf9f64b00a3f19) |
| 25 11:47 | 1 | Hidden gift given | [`0x326e900e…`](https://testnet.bscscan.com/tx/0x326e900e4801e3da9d21b1537ec8b19000770ff4a38495226545235cd49c473d) |
| 25 11:48 | 1 | Vote passed, paydays begin | [`0x5d00bf9d…`](https://testnet.bscscan.com/tx/0x5d00bf9d3731368b7fdfbd1e689c5d5a64ea71c40bb53f13358b7cbf3d0cd268) |
| 25 11:51 | 1 | Payday run | [`0x50b4c916…`](https://testnet.bscscan.com/tx/0x50b4c916b37acc08112fb9f4d26fd04b528cc1c3be870a0a3725f347b7c1a92e) |
| 25 11:52 | 1 | Pay collected | [`0xa084eec8…`](https://testnet.bscscan.com/tx/0xa084eec846c8448de490b11b0bbd93d51becc5bcfdb874f9115dd6c11dd070e3) |
| 25 12:11 | 1 | Gift held back | [`0x2b84d64a…`](https://testnet.bscscan.com/tx/0x2b84d64a9b41051d4dcf5232c07d762d16b65181e5629d9aaed24faafe51da9b) |
| 25 12:12 | 1 | Held money released | [`0xe9cf66ed…`](https://testnet.bscscan.com/tx/0xe9cf66ed2d3233c520cfe0e3ada3c75af7b4604ce7a234ed877133a58de03cc6) |
| 25 12:12 | 1 | Held money taken back | [`0x04f27332…`](https://testnet.bscscan.com/tx/0x04f273324d205915999a1d99901fff350dddb9f8b661108c06e1aa87bd8a18b9) |
| 25 12:13 | 1 | Strength asked in private | [`0x9d926019…`](https://testnet.bscscan.com/tx/0x9d92601972f31053f0f4e1660d39b4d0eaef59c7d94a8362e124bf7f1927e9f1) |
| 25 12:14 | 1 | Strength answer published | [`0x22640364…`](https://testnet.bscscan.com/tx/0x226403645fc42578d7b83d14326f086fde6e1372f1995f4c45e20ea0395c308a) |
| 25 12:14 | 1 | Strength proved | [`0x3a044a94…`](https://testnet.bscscan.com/tx/0x3a044a944cec96ad5b5f1bac09c6cb2d3077fe37827cca2ab6f4a0bd37e591df) |
| 25 12:15 | 1 | Fund ended | [`0x7dc12f82…`](https://testnet.bscscan.com/tx/0x7dc12f82ba1ecac8ffe91ccb3e26797cdc4d9964945cefb83918ac27f0422e9b) |
| 25 12:16 | 1 | Signed totals opened | [`0xad9d1ce6…`](https://testnet.bscscan.com/tx/0xad9d1ce634f098effb07f128026653d78239f4809b9f7e5748545d94134bcf0f) |
| 25 12:16 | 1 | Share sent back | [`0x34b3433e…`](https://testnet.bscscan.com/tx/0x34b3433e82d9e77799612d7672965dd2ad45e7acb6135e321c0a91dc24a1823c) |
| 25 12:17 | 2 | Fund started | [`0x16f3b67e…`](https://testnet.bscscan.com/tx/0x16f3b67e70ca8b3f1da6afb74f245ada262ed8b9472401c6e234047176fcdc19) |
| 25 12:18 | 2 | Member invited | [`0x32ad4451…`](https://testnet.bscscan.com/tx/0x32ad4451232860e8f6e7ac5876fcef5d02b2a8f626d971368d2fc9f647eda7fd) |
| 25 12:18 | 2 | Member joined | [`0x294243d9…`](https://testnet.bscscan.com/tx/0x294243d9e56eb7593faf6a1155b1ceb5cca1e1d503e6c8db627515d31839bed2) |
| 25 12:18 | 2 | Member list locked | [`0x16e7300e…`](https://testnet.bscscan.com/tx/0x16e7300e296883369e1e3df1c424b02401995636cb932bb32afc182dac9b1209) |
| 25 12:20 | 2 | Hidden gift given | [`0x653fde5a…`](https://testnet.bscscan.com/tx/0x653fde5a86c96b4aff5f1738f91fbe148cc3ebadf0dd93ba2519a002cd817029) |
| 26 06:47 | 3 | Fund started | [`0xf53c781f…`](https://testnet.bscscan.com/tx/0xf53c781f3abe9dff944c2a70ad3f81ea6cfb569f33157a2b66a7d652bdd27c71) |
| 26 06:48 | 3 | Member invited | [`0xe351478f…`](https://testnet.bscscan.com/tx/0xe351478fcac4f76be629ebded6daf25c46fb3bdd5f8ebccac93e8291327b4d5d) |
| 26 06:48 | 3 | Member joined | [`0x01d6c39c…`](https://testnet.bscscan.com/tx/0x01d6c39c8b48f7d869004c7fd751d25331ae0212ca9477c0c6a8fbdee197bae8) |
| 26 06:49 | 3 | Member joined | [`0x22a8a700…`](https://testnet.bscscan.com/tx/0x22a8a700894640aa7b0359c77d3c6e1ed4c14b969dceeac5e09f27b9efed12c4) |
| 26 06:49 | 3 | Member joined | [`0xb0e8b423…`](https://testnet.bscscan.com/tx/0xb0e8b42379523c902d537d2d00e9ea6b7612c6ebbf427d2c569133c330ecd63a) |
| 26 06:50 | 3 | Member joined | [`0xab91bc23…`](https://testnet.bscscan.com/tx/0xab91bc2345e1e9d59f620d34b04b92eeb1767672827855307d590202dd46f926) |
| 26 06:50 | 3 | Member joined | [`0xc61f081c…`](https://testnet.bscscan.com/tx/0xc61f081ccd5b21f60c83f0c0c2f23d884695778eee7e720de0cf7f02c094b70d) |
| 26 06:53 | 3 | Member list locked | [`0x5fc40868…`](https://testnet.bscscan.com/tx/0x5fc40868f5e83d993608a2c395da9aee6a2e426665ed99fe8981de0c3362de09) |
| 26 06:55 | 3 | Hidden gift given | [`0xf8c279d4…`](https://testnet.bscscan.com/tx/0xf8c279d446c601e1eec5b2cd07786b4993031b2339fe044511cb85a3bb821a85) |
| 26 06:57 | 3 | Vote counted | [`0x47d6d892…`](https://testnet.bscscan.com/tx/0x47d6d892e1a3db5c4d8b00dce08317c703c5745a5013f2470283f4fa3dc32d5b) |
| 26 06:58 | 3 | Vote counted | [`0x8a3065d1…`](https://testnet.bscscan.com/tx/0x8a3065d149f856fcda828360169568674bae9970aa0f70dfbab96ef484ec60da) |
| 26 06:59 | 3 | Vote passed, paydays begin | [`0x58bd7711…`](https://testnet.bscscan.com/tx/0x58bd77110d6e48da922722893cbdb48e1ff70147bae66ebea0d29b50e6a88bcb) |
| 26 07:09 | 3 | Payday run | [`0x1cd08e5c…`](https://testnet.bscscan.com/tx/0x1cd08e5c2fdef88d089994b1a4b76a7c70661d9e413e02902ea2c6ad1c130779) |
| 26 07:09 | 3 | Pay collected | [`0x8c90e623…`](https://testnet.bscscan.com/tx/0x8c90e623973ca115543a56c54ddeeb9d63f06e3ed6a20c71af4aefe061fabe1b) |
| 26 07:10 | 3 | Pay collected | [`0xa03f26ce…`](https://testnet.bscscan.com/tx/0xa03f26cebb77564924c109aa42f3b693b5f1319092782492c5c8930b6f53e323) |
| 26 07:10 | 3 | Pay collected | [`0x85521719…`](https://testnet.bscscan.com/tx/0x8552171950c413a6bb59224110cfa7163ba2ccc7d8116584fd0723c6bb886765) |
| 26 07:10 | 3 | Pay collected | [`0x7c833aa8…`](https://testnet.bscscan.com/tx/0x7c833aa894ba074d7f92da127262f7506558d6ff9c5dd527f62b4c3d71e721db) |
| 26 07:10 | 3 | Pay collected | [`0x065f9c33…`](https://testnet.bscscan.com/tx/0x065f9c3391a0b87515d81d166659aee18e0569fa852194702a2c3a7a072a5ea1) |
| 26 07:15 | 3 | Vote counted | [`0x4d4cac79…`](https://testnet.bscscan.com/tx/0x4d4cac7974b0dcd33b14a5c75189475d591742810db32d11eb38ee23ee12f8b2) |
| 26 07:16 | 3 | Vote counted | [`0x9b10c594…`](https://testnet.bscscan.com/tx/0x9b10c5941248228c8851b42cf2fb79f0f65e1fecf8a01d1c7902c859affc9f1b) |
| 26 07:16 | 3 | Fund ended | [`0x6151e1f9…`](https://testnet.bscscan.com/tx/0x6151e1f94886f27860b2b50bbb59df870510630defcf7be72fe023147552db97) |
| 26 07:18 | 3 | Signed totals opened | [`0xe0857fac…`](https://testnet.bscscan.com/tx/0xe0857fac6c24149a705200bd60f434f8c1f05d0c6e3b6404bb347e41b9170b3f) |
| 26 07:18 | 3 | Share sent back | [`0x4981d1a4…`](https://testnet.bscscan.com/tx/0x4981d1a49c8e921697a5e942ee301c2bf7fd6f89a4c30c47f78f8198a830cd38) |

</details>

## The problem

Anyone can open a team's wallet on a block explorer and see how many weeks of pay are left. Backers can panic, and whoever is negotiating with the team knows how desperate it is.

Hiding the money in one private wallet only moves the problem. Somebody owns that wallet, sees everything, and can take everything. Encryption hides the number. Holdout makes a hidden number safe to share: no owner, a vote before any payday, a private warning before the money runs out, and a way to prove strength without showing the balance.

It has happened outside crypto too. In 2023 the United Auto Workers' strike fund was public: about $825 million, paying $500 a week. [Analysts told the other side it would last about 12 weeks](https://www.axios.com/2023/08/25/uaw-strike-fund-gm-stellantis-ford). When your savings are public, the other side only has to wait.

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

## Path to mainnet

Zama is live on BNB Smart Chain testnet, and its [BNB mainnet launch is planned for 2027](https://theblock.co/news/ecosystems/2026-12-15-zama-expands-beyond-ethereum-with-confidential-tokens-bnb-chain-targets-2027-mainnet-launch-455300). Holdout cannot go live there before that. The order from here:

1. **Outside audit** of the one contract, `contracts/Holdout.sol`. Nothing holds real money before this.
2. **Real dollars.** The token address is set when the contract is deployed, so a real confidential stablecoin replaces the test one without changing the contract.
3. **Real waiting times.** The shortest payday and the shortest notice are also set at deployment. Testnet uses 60 seconds and 2 minutes. Mainnet would use at least three days of notice.
4. **Mainnet addresses.** Update Zama's library to a release that includes BNB mainnet, rebuild, and run all 55 tests again.
5. **Small groups first**, with a low limit agreed with each group, while people outside this project try to break it.
6. **Different pay for different people.** Everyone in a fund gets the same pay today. Real teams will need this, and it means a new contract and a new audit.

There is no admin key and no upgrade switch, so nobody can change a live fund. The cost is that a fix means a new contract, and groups move by ending the old fund and getting refunds.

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
