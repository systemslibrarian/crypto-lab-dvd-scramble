# DVD Scramble Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-dvd-scramble/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/key_recovery.py` and read it. It already asks the game for the known bytes
   and shows you both helper calls.
2. Run it. It returns five zero bytes, so it wins about one game in a trillion.

   ```sh
   python3 run_game.py starters/key_recovery.py
   ```

3. Change the program until it wins every game.

On Windows, type `py` instead of `python3`.

## The construction

This lab's generator is Boneh and Shoup's teaching variant of the CSS stream cipher
(*A Graduate Course in Applied Cryptography* v0.6, section 3.8). It has two linear feedback
shift registers:

- a **17-bit** register with taps 14 and 0, seeded from key bytes 1 and 2, lowest byte first,
  with its top bit forced to 1;
- a **25-bit** register with taps 12, 4, 3 and 0, seeded from key bytes 3, 4 and 5, lowest
  byte first, with its top bit forced to 1.

Each register is clocked eight times for every output byte, lowest bit first. The two bytes
are added, and the carry is kept for the next byte. The key is 40 bits, so there are
1,099,511,627,776 keys. The book says that deployed CSS put its forced bits in other places and
threw some early output bytes away; this model follows the book's simpler version. It is a
teaching model: it reads no DVD, and it holds no real CSS player key, disk key or title key.

## The exercise

| File | Your program receives | It must return |
| --- | --- | --- |
| `key_recovery.py` | 8 keystream bytes of a new 40-bit key | that key, as exactly 5 bytes |

Return the key as `bytes`: two bytes for the 17-bit register's seed, then three bytes for the
25-bit register's seed, each lowest byte first — the same order the game drew them in.

**You win a game** when the keystream of the key you return equals the 8 bytes you were given
**and** continues with the 32 bytes after them, which your program never sees. Both parts are
reported separately. Returning anything that is not exactly 5 bytes ends the game as an error,
and an error is never a win.
As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

**The oracle**, with the limits the page uses as well:

| Call | Cost | What you get |
| --- | --- | --- |
| `oracle.info()` | free | the numbers of this game: `key_bytes` 5, `known_bytes` 8, `unseen_bytes_checked` 32, `register1_bits` 17, `register2_bits` 25, `register1_output_bytes` 3, `seed_max` 65535, `max_seeds_per_call` 2048, `max_candidates_per_call` 2048, `second_seed_max` 16777215, `input_budget` 262144, `call_limit` 512, `public_calls` 32 |
| `oracle.known()` | free | the 8 known keystream bytes, the same bytes every time |
| `oracle.small_register(first_seed, count)` | `count` | for each seed from `first_seed` to `first_seed + count - 1`, the first **three** output bytes of the 17-bit register **alone**, read as one number, lowest byte first; at most 2,048 seeds in one call, and seeds run from 0 to 65,535 |
| `oracle.survivors(first_seed, second_seeds)` | one per candidate | the positions in your list of the candidate keys whose keystream reproduces all 8 known bytes. Candidate number `i` is the key made from the 17-bit seed `first_seed + i` and the 25-bit seed `second_seeds[i]`; at most 2,048 candidates in one call |

`oracle.info()` and `oracle.known()` may be called 32 times in one game. The counted calls
share one budget of **262,144 inputs** per game, which is four times the 65,536 seeds of the
17-bit register. Breaking any of these rules ends the game as an error, even if your program
catches the error. One game allows at most 512 calls to `small_register` and `survivors`
together, so ask in large batches; the worked answer makes at most 64.

Before you run anything, decide how often a program that simply guesses a key would win.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: one worked answer. Try it yourself first.
- `oracle.py`: the generator, the game and its rules.
- `run_game.py`: plays the games and counts the wins.
- `labkit/`: small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself, including keystream values that were
  computed outside this repository. Run them with `python3 -m unittest discover -s tests`.

## Where the attack comes from

Frank A. Stevenson, *Cryptanalysis of Contents Scrambling System*, 8 November 1999, section 2:
"a trivial 2^16 attack is possible with output bytes known for i = {1,2,3,4,5,6}. Guess the
initial state of LFSR1, and clock out 4 bytes. O2(1), O2(2), O2(3), O2(4) can then be uniquely
determined … The guess on LFSR1 can then be verified by clocking out 2 or more bytes of the
cipher and comparing the result." The report describes six known bytes; this game gives you
eight, so that almost always only the right key survives and your measured success rate is about the
attack and not about a lucky choice between two candidates.

A 40-bit key was already short in 1999. This exercise shows something else: adding two small
registers lets a guess of the smaller one determine the larger one, so the work is about 2^16
instead of 2^40. Nothing here says anything about a modern cipher.
