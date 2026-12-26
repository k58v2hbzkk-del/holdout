# Loopholes: what we attacked, what we closed, what is left

Not audited. Test networks only. Every "closed" row has a test in [`test/holdout.ts`](test/holdout.ts).

## Closed

| Attack | What stops it |
|---|---|
| The organiser adds fake wallets once money arrives | The founding list locks before the first gift. After that only a vote of more than half the members changes it |
| The organiser holds back an invitation and uses it later | Founder invitations die when the fund opens |
| The organiser lists a famous wallet, or a mistyped one | Nobody is a member until their own wallet accepts |
| Members are thrown out until one person controls the fund | Removal needs the same vote, and someone who can vote must remain |
| A fake group ends the fund and keeps what is left | There is no address to send it to. What is left goes back to the givers, in proportion |
| A group that is fake from day one starts a "fight" and drains the fund | The first vote to start opens a public notice: one period, and never less than three days in real use. Until it ends, every giver can take back everything they gave |
| A giver ignores the notice, or gives after the fight began, and the group is fake | They can hold the gift in their own pocket. The fund cannot use a cent until the giver releases it, a little at a time if they like, and the rest can be taken back at any time |
| A rich enemy gives a fortune, lets the group boast, then pulls it out | Strength can be checked only after the notice ends, when gifts are locked |
| An enemy runs paydays while the group is still saving | Paydays run only after the members vote to start, and stop when they vote to stop |
| An enemy runs the payday early, while the fund is a dollar short, to waste the week | A short payday can be run again in the same period. It can never pay twice |
| Rushing in first when money is short | Everyone's pay is set aside at once, or nobody's is |
| A spy adds small gifts and retries to count the money | "Is the next payday covered?" is answered once per period |
| The organiser asks many questions to find the total | One question per period |
| Publishing an old answer from richer days | An answer can be published only in the period it was checked |
| Faking an answer or the final totals | Only numbers signed by Zama's key holders are accepted |
| Claiming to give money you do not have | The fund counts what arrived |
| Giving late to take out other people's money | A refund is never more than the gift |
| Reusing votes from a removed member, or very old votes | Removal cancels open proposals, and proposals expire after four periods |
| Spending another fund's money | Each fund has its own encrypted record |
| Everyone disappears and the money is stuck | After 180 days without any member activity, anyone can end the fund and givers are refunded |

## Still open, because code cannot fix them

1. **Money you hand over to the wrong people.** Held money is safe even if you never look again. Money you released, or gave directly, can be lost if the group is fake and you miss the notice or give after the fight has begun. Release a little at a time, and read the founding list first. Code cannot tell who owns a wallet.
2. **A majority that turns.** If more than half of the members are bribed, they can stop or end the fight. They can also vote in extra wallets of their own and be paid for each one, which drains the fund faster. Every new member is public, and money a giver still holds back stays safe, but money already given is not. Watch the member list, and release a little at a time.
3. **Turning ordinary dollars into confidential ones is public.** Add up what every giver converted, take away the paydays already run, and you have the most that can be left. That is a ceiling, not the amount, but it can be a close one. Someone who converts $5,000 and gives straight away can be guessed. Convert more than you plan to give, do it early, and keep the rest private.
4. **What goes out can be estimated** from the member list, the pay and the dates. What came in, and so what is left, stays hidden.
5. **A member can talk.** They can tell the other side that the next payday is not covered.
6. **While a payday is short, a member can learn how short** by adding gifts and running it again. It costs them real gifts.
7. **The organiser learns one yes or no per period.** Over many periods that narrows down how long the money lasts.
8. **Asking without publishing is visible.** Watchers may guess the answer was no. Check every period, whether or not you publish.
9. **Ending opens the two totals to everyone.** If only one person gave, that shows their gift.
10. **Names are not checked.** Anyone can create a fund called after a real group. Get the fund number from the group itself.
11. **Pay nobody collected before the fund ended** stays waiting for that member and is not part of the refunds.
12. **Zama's network, the token contract and wallets** are trusted. A failure there affects every app built on them.
