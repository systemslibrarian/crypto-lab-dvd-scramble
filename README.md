# DVD Scramble

## What It Is

Implements the bit-serial, two-LFSR Content Scrambling System generator in Boneh–Shoup v0.6 §3.8. A 16-bit guess of one register algebraically determines the other 24-bit seed; the attack verifies known bytes and a separate 32-byte future. This is the book’s teaching variant, not a DVD player or the deployed CSS key hierarchy. In the **Challenge**, students write that key recovery themselves in Python inside the page and measure how often it wins against fresh random keys. Not production crypto — a teaching demo. All material is generated in memory; this static site has no account, backend or key storage.

## Exhibits

1. Clock the 17-bit and 25-bit registers and watch their bytes, carry and output.
2. Supply three to eight known bytes; a worker enumerates 65,536 smaller-register seeds and counts the actual survivors.
3. Independently verify the recovered key against 32 unseen output bytes.
4. Measure candidate throughput. The full-space time estimate assumes equal per-candidate cost for two different procedures. The count ratio alone cannot establish a runtime speedup.
5. **Challenge**: write the key recovery yourself in Python, in the page, and measure it over 10 to 20 fresh games.

## Challenge: Recover the Key in Python

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-dvd-scramble/#challenge) lets
students write and run Python in the page. It has one exercise, at intermediate level.

| Exercise | What the program receives | What it must return |
| --- | --- | --- |
| Key recovery | the first 8 keystream bytes of a new 40-bit key | that key, as exactly 5 bytes |

The five bytes are read as the generator reads them: two for the 17-bit register’s seed, three
for the 25-bit register’s seed, each lowest byte first. The program may also call two helpers,
which share one budget of 262,144 inputs a game — four times the 65,536 seeds of the 17-bit
register: `small_register(first_seed, count)` returns, for up to 2,048 seeds in a row, the first
three output bytes of the 17-bit register alone as one number, and
`survivors(first_seed, second_seeds)` names which of up to 2,048 candidate keys reproduce all
eight known bytes. One game allows at most 512 calls to these two helpers together, so a
program asks in batches. `info()` and `known()` are free, 32 calls a game.

Every game draws a new 40-bit key from `crypto.getRandomValues` (`secrets` in the kit). A game
is won only when both of these are true, judged with the lab’s own `generate`:

1. The keystream of the returned key starts with the 8 bytes the game handed out.
2. It continues with the next 32 bytes, which the program never sees.

Each condition is reported on its own. An exception, a wrong return type, a broken limit or a
timeout stops the run as an error and is never counted as a win.

Predicted results, before any run: the worked answer wins every game, because for the true seed
the subtraction returns the other seed exactly, and the chance that any of the 65,535 wrong
guesses also survives all 8 known bytes is about 6 × 10⁻⁸. The starter returns five zero bytes and wins with probability
2⁻⁴⁰ ≈ 9 × 10⁻¹³ a game. The same program with the subtraction removed — a control — keeps
guessing the small register but never determines the large one: its 65,536 candidates fit all
eight bytes with probability about 4 × 10⁻¹⁵, so it ends with the same five zero bytes as the
starter and also wins with probability about 9 × 10⁻¹³ a game. Measured in the browser: 10 of 10,
0 of 10 and 0 of 10.

The take-home kit (`python/`, downloadable from the panel) plays the same game on a computer
with Python 3.10 or newer: `python3 run_game.py starters/key_recovery.py`. It holds the
starter, the worked answer, an independent Python version of the game, keystream values computed
outside this repository (`python/fixtures/key-recovery.json`) and its own tests. The attack is
the one in Stevenson’s 1999 report, section 2; the report describes it with six known bytes,
and this game hands out eight so that almost always only the right key survives.

## When to Use It

Use this to study the exact mechanism and its failure boundary. Do not use the toy implementation, keys or protocols in a deployed security system.

## Live Demo

[Open DVD Scramble](https://systemslibrarian.github.io/crypto-lab-dvd-scramble/) to drive the exhibits. The build uses Vite's `/crypto-lab-dvd-scramble/` base for GitHub Pages.

## What Can Go Wrong

Three known bytes leave 65,536 candidates. With more known bytes, the generator’s invertible adder lets a six-byte transcript often identify the entire 40-bit seed. The recovered-key verdict is an alarm, not a victory for the cipher.

## Real-World Usage

CSS was a historical DVD scrambling system. This repository does not use, parse, or decrypt DVD content. According to the book, its variant differs from deployed CSS in forced-bit placement and discarded early bytes.

## How to Run Locally

```sh
npm ci
npm run dev
```

## Build & Verify

```sh
npm test
npm run build
npx playwright install chromium
npm run test:a11y
npm run test:mutations
npm run test:challenge-mutations  # proves that the Challenge tests notice a broken rule
```

30 executed unit cases, 17 of them for the Challenge; 1,000 independently generated keys × 256 bytes checked across two implementations, plus key recovery under both byte conventions. The book variant has no published KAT, so the test routes are independent re-derivations. The replayable mutation harness contains 13 concrete source patches, and a second harness (`npm run test:challenge-mutations`) contains 38 for the rules of the Challenge; each one must make the test that owns it fail. Each run first passes its named baseline test, requires a non-empty diff, a successful build and changed JavaScript bundle hash, then requires the owning test to fail and restores the original hash. The Playwright suite contains ten claims tests, eleven Challenge tests and two accessibility state drives at 1280px and 320px, which now also walk a finished and a stopped Challenge run. It scans reachable desktop and mobile states for WCAG 2.1 A/AA issues and independently rederives displayed claims. GitHub Actions runs unit tests, production build and browser gate before deploying; it also gates Dependabot pull requests, groups minor/patch npm updates and dispatches a deploy after an automated merge.

## Performance

All runs are local to the browser. Work figures shown in the page are either actual counted operations or explicitly labelled mathematical estimates/extrapolations. Workers keep long searches cancellable where used. No speed number is a claim about a production deployment.

## Sources

- [Boneh–Shoup v0.6 §3.8](https://toc.cryptobook.us/)

## Deviations from the brief

- **Full carry is intentional (DV-BE1).** [Boneh–Shoup v0.6 §3.8](https://crypto.stanford.edu/~dabo/cryptobook/BonehShoup_0_6.pdf) prints an update based on x+y alone, omitting incoming carry. At x+y=255 with incoming carry=1, it contradicts the same section's mod-2^24 identity. This lab uses `sum=x+y+carry; z=sum&255; carry=sum>>>8`, consistent with the full addition in [libdvdcss css.c](https://people.freebsd.org/~wpaul/7_2_RELEASE/mplayer/css.c). No GPL source code was copied. A deterministic counterexample (s1=0x434c, s2=0x9cbcf2), plus 10,000 fresh random keys, checks the identity; a concrete book-rule mutation must fail.
- **Exhaustive counts are honest.** The displayed search actually enumerates all 65,536 guesses to count ambiguity. It cannot stop at the hidden true key without an oracle. The brief's “fewer than 65,536” fixture and average 2^15 conflate exhaustive enumeration with externally verified early stopping. The 200-random-key test retains and verifies the true key, records actual work of 65,536 per search, and separately measures its retrospective position. One measured run gave a mean position of 33,921.54; this is not a count claimed by the attack. Six public bytes usually identify one key, but can leave multiple candidates.
- **Private bytes verify, never select.** The original UI filtered all public candidates against 32 hidden bytes and could falsely announce recovery from only three public bytes. Recovery now requires exactly one candidate *before* private verification. Ambiguous sets stay undetermined. Typed public bytes have no private continuation and never receive a recovered-secret verdict.
- **Mutation runner hardening.** The old text-search runner could accept timeouts as kills. The structured-report runner rejects infrastructure failures, retries and wrong-test failures; checks actual build and bundle changes; and reruns the restored baseline. The obsolete no-worker-message mutation was replaced by an observation-loss mutation that fails an owning assertion instead of hanging.

## Audit verification

`src/css/audit.test.ts` checks the 10,000-key identity, 200 independently generated six-byte samples, ambiguity, impossible bytes, cancellation and worker boundaries. The 200-key test logs its measured mean and ambiguity count on each run (`npx vitest run src/css/audit.test.ts --reporter=verbose`). `e2e/reference.ts` independently implements the bit recurrence and enumerates survivors; browser tests recompute displayed keys, future bytes, counters, rate arithmetic and histogram counts. The full accessibility machinery is adapted from the Schnorr reference; no known non-text failures are exempted.

Counts: `npx vitest list --json` lists declarations; `npm test` expands parameter rows to 30 cases. `npx playwright test --list` lists 23 browser tests. `scripts/mutations.json` contains 13 entries and `scripts/challenge-mutations.mjs` 38. No tests are skipped.

Mutation restoration hashes the JavaScript files listed by each fresh Vite build manifest. Unreferenced files left by browser artifact collection are excluded; baseline, mutant and restored builds still have to satisfy every assertion and hash check.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original CSS system publication.** Makoto Tatebayashi, Natsume Matsuzaki, Hideshi Ishihara, Yoshihisa Fukushima. DVD著作権保護システム [DVD Content Scramble System]. ITE Technical Report 21(31), 1997, pp. 15–19. [doi:10.11485/itetr.21.31.0_15](https://doi.org/10.11485/itetr.21.31.0_15). The original 1997 Japanese-language system overview, with the English title supplied by its publisher.
- **The 1999 cryptanalysis of CSS.** Frank A. Stevenson. Cryptanalysis of Contents Scrambling System. 8 November 1999. [Author's 1999 report (no DOI listed)](https://insecure.org/news/cryptanalysis_of_contents_scrambling_system.htm). Section 2 describes the CSS stream cipher as a 17-bit and a 25-bit shift register whose output bytes are added with a carry, and gives the guess-and-determine attack with six known output bytes: guessing the start of the smaller register determines the larger register's state. That is the attack in Exhibit 2 and in the Challenge; sections 3 and 4, on the mangling step and the disk-key hash, are outside this lab.
- **Summation generator and correlation immunity.** Rainer A. Rueppel. Correlation Immunity and the Summation Generator. Advances in Cryptology — CRYPTO ’85, LNCS 218, Springer, 1986, pp. 260–272. [doi:10.1007/3-540-39799-x_20](https://doi.org/10.1007/3-540-39799-x_20). Studies the correlation immunity of the summation generator, which adds the outputs of shift registers as integers with a carried bit; CSS combines its two registers with the same kind of carried addition, one byte at a time (Exhibit 1).
- **Divide-and-conquer attacks on combiners.** T. Siegenthaler. Design of Combiners to Prevent Divide and Conquer Attacks. Advances in Cryptology — CRYPTO ’85, LNCS 218, Springer, 1986, pp. 273–279. [doi:10.1007/3-540-39799-x_21](https://doi.org/10.1007/3-540-39799-x_21). Addresses how to design the function that combines several shift registers against divide-and-conquer attacks, which solve for one register at a time instead of the whole key; Exhibit 2 is such an attack on CSS, with 2¹⁶ guesses of the smaller register instead of 2⁴⁰ keys.
- **Correlations in combiners with memory.** Willi Meier, Othmar Staffelbach. Correlation Properties of Combiners with Memory in Stream Ciphers. Journal of Cryptology 5(1), 1992, pp. 67–86. [doi:10.1007/bf00191322](https://doi.org/10.1007/bf00191322). Studies the correlation properties of combiners whose output depends on state kept from one step to the next; the carry of the CSS byte adder is such memory (Exhibits 1 and 3).
- **2-adic analysis of combiners with memory.** Andrew Klapper, Mark Goresky. Feedback Shift Registers, 2-Adic Span, and Combiners with Memory. Journal of Cryptology 10(2), 1997, pp. 111–147. [doi:10.1007/s001459900024](https://doi.org/10.1007/s001459900024). Analyses shift registers and combiners with memory through the 2-adic numbers, in which addition with carry is ordinary integer arithmetic; Exhibit 3 uses that view when it reads three carried byte additions as one addition modulo 2²⁴.
- **Guess-and-determine attacks on LFSR ciphers.** Enes Pasalic. On Guess and Determine Cryptanalysis of LFSR-Based Stream Ciphers. IEEE Transactions on Information Theory 55(7), 2009, pp. 3398–3406. [doi:10.1109/tit.2009.2021316](https://doi.org/10.1109/tit.2009.2021316). Analyses guess-and-determine attacks on LFSR-based stream ciphers, which guess some secret state bits and determine the rest from the keystream; Exhibit 2 guesses the smaller register’s 16 bits and determines the larger register’s 24-bit seed.

<!-- END GENERATED FURTHER READING -->

The page and this list share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [LFSR Forge](https://systemslibrarian.github.io/crypto-lab-lfsr-forge/)
- [Export Grade](https://systemslibrarian.github.io/crypto-lab-export-grade/)
- [Air Stream](https://systemslibrarian.github.io/crypto-lab-air-stream/)
- [WEP Crack](https://systemslibrarian.github.io/crypto-lab-wep-crack/)

<!-- END GENERATED RELATED DEMOS -->

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
