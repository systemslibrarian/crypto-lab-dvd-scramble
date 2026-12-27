import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { OracleHandlers } from 'crypto-lab-hidden-bit/experiments';
import { generate } from '../css/css';
import {
  BUDGET,
  CALL_LIMIT,
  CALL_LIMIT_MESSAGE,
  KEY_BYTES,
  KNOWN_BYTES,
  MAX_CANDIDATES_PER_CALL,
  MAX_SEEDS_PER_CALL,
  PUBLIC_LIMIT,
  REGISTER1_BITS,
  REGISTER1_OUTPUT_BYTES,
  REGISTER2_BITS,
  SECOND_SEED_MAX,
  SEED_MAX,
  UNSEEN_BYTES,
  createKeyRecoveryChallenge,
  evaluateRecovery,
  explainRecovery,
  keyFromBytes,
  registerValue,
  splitStream,
  streamOf,
} from './key-recovery';

const FIXTURE = JSON.parse(
  readFileSync(new URL('../../python/fixtures/key-recovery.json', import.meta.url), 'utf8'),
) as {
  register1_period: number;
  register1_first3_hex: Record<string, string>;
  keys: { key_hex: string; register1_seed: number; register2_seed: number; known_hex: string; unseen_hex: string; keystream_40_hex: string }[];
  three_byte_twin: { key_a_hex: string; key_b_hex: string; shared_first3_hex: string; key_a_known_hex: string; key_b_known_hex: string };
  construction: Record<string, unknown>;
};

const bytes = (hex: string): Uint8Array =>
  Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
const hex = (data: Uint8Array): string => Array.from(data, (byte) => byte.toString(16).padStart(2, '0')).join('');
/** Read a hexadecimal byte string as one number, lowest byte first. */
const value = (text: string): number => Array.from(bytes(text)).reduce((total, byte, index) => total + byte * 256 ** index, 0);
const FIRST = FIXTURE.keys[2]!;

/** The reference attack, written against the oracle exactly as a student's program sees it. */
async function solve(oracles: OracleHandlers, options: { subtract?: boolean } = {}): Promise<Uint8Array> {
  const known = (await oracles.known!([])) as Uint8Array;
  const z = known[0]! | (known[1]! << 8) | (known[2]! << 16);
  for (let first = 0; first <= SEED_MAX; first += MAX_SEEDS_PER_CALL) {
    const xs = (await oracles.small_register!([first, MAX_SEEDS_PER_CALL])) as number[];
    const seconds = xs.map((x) => ((options.subtract === false ? z : z - x) & 0xffffff) >>> 0);
    const places = (await oracles.survivors!([first, seconds])) as number[];
    for (const place of places) {
      const s1 = first + place;
      const s2 = seconds[place]!;
      return Uint8Array.from([s1 & 255, s1 >> 8, s2 & 255, (s2 >> 8) & 255, s2 >> 16]);
    }
  }
  return new Uint8Array(KEY_BYTES);
}

describe('DVD Scramble key-recovery Challenge', () => {
  it('the contract constants and what info() discloses', async () => {
    expect([KEY_BYTES, KNOWN_BYTES, UNSEEN_BYTES, REGISTER1_OUTPUT_BYTES]).toEqual([5, 8, 32, 3]);
    expect([REGISTER1_BITS, REGISTER2_BITS, SEED_MAX, SECOND_SEED_MAX]).toEqual([17, 25, 65535, 16777215]);
    expect([MAX_SEEDS_PER_CALL, MAX_CANDIDATES_PER_CALL, BUDGET, PUBLIC_LIMIT, CALL_LIMIT]).toEqual([2048, 2048, 262144, 32, 512]);
    // The budget is four times the 65,536 guesses the attack needs and far below the 2^24
    // candidate keys that guessing the larger register instead would cost.
    expect(BUDGET).toBe(4 * (SEED_MAX + 1));

    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    const info = (await game.oracles.info!([])) as Record<string, number>;
    expect(info).toEqual({
      key_bytes: 5,
      known_bytes: 8,
      unseen_bytes_checked: 32,
      register1_bits: 17,
      register2_bits: 25,
      register1_output_bytes: 3,
      seed_max: 65535,
      max_seeds_per_call: 2048,
      max_candidates_per_call: 2048,
      second_seed_max: 16777215,
      input_budget: 262144,
      call_limit: 512,
      public_calls: 32,
    });
    // Nothing in info() names the key or any byte of the keystream.
    expect(JSON.stringify(info)).not.toContain(String(FIRST.register1_seed));
    expect(JSON.stringify(info)).not.toContain(String(FIRST.register2_seed));
    await expect(game.oracles.info!(['please'])).rejects.toThrow('Call oracle.info() with nothing between the parentheses.');
  });

  it('the game hands out eight known bytes and keeps 32 more, exactly as the fixture says', async () => {
    for (const record of FIXTURE.keys) {
      const key = bytes(record.key_hex);
      expect(keyFromBytes(key)).toEqual({ s1: record.register1_seed, s2: record.register2_seed });
      expect(hex(streamOf(keyFromBytes(key), 40))).toBe(record.keystream_40_hex);

      // The bytes the student sees, and the ones kept back for the check after them.
      const split = splitStream(streamOf(keyFromBytes(key), KNOWN_BYTES + UNSEEN_BYTES));
      expect([hex(split.known), hex(split.unseen)]).toEqual([record.known_hex, record.unseen_hex]);
      expect([split.known.length, split.unseen.length]).toEqual([KNOWN_BYTES, UNSEEN_BYTES]);

      const game = createKeyRecoveryChallenge({ key });
      const known = (await game.oracles.known!([])) as Uint8Array;
      expect(hex(known)).toBe(record.known_hex);
      const outcome = await game.finish(key);
      expect(outcome.won).toBe(true);
      expect(outcome.record).toMatchObject({ known_bytes: record.known_hex, returned_key: record.key_hex });
      await expect(game.oracles.known!([])).rejects.toThrow('This game has ended');
    }
  });

  it('small_register returns the first three output bytes of the 17-bit register', async () => {
    for (const [seed, expected] of Object.entries(FIXTURE.register1_first3_hex)) {
      expect(registerValue(Number(seed))).toBe(value(expected));
      expect(registerValue(Number(seed))).toBeLessThanOrEqual(256 ** REGISTER1_OUTPUT_BYTES - 1);
    }
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    const block = (await game.oracles.small_register!([0, 3])) as number[];
    expect(block).toEqual(['0', '1', '2'].map((seed) => value(FIXTURE.register1_first3_hex[seed]!)));
    // One broken rule ends a game, so every refusal below needs a game of its own.
    await expect(createKeyRecoveryChallenge().oracles.small_register!([0])).rejects.toThrow('two whole numbers');
    await expect(createKeyRecoveryChallenge().oracles.small_register!([0.5, 4])).rejects.toThrow('two whole numbers');
  });

  it('survivors names the candidate keys that reproduce every known byte', async () => {
    const key = bytes(FIRST.key_hex);
    const { s1, s2 } = keyFromBytes(key);
    const game = createKeyRecoveryChallenge({ key });
    // The true key sits at its own place; its neighbours on either side do not fit.
    const seconds = [(s2 + 1) % (SECOND_SEED_MAX + 1), s2, s2];
    expect(await game.oracles.survivors!([s1 - 1, seconds])).toEqual([1]);
    const second = createKeyRecoveryChallenge({ key });
    expect(await second.oracles.survivors!([0, [0, 1, 2]])).toEqual([]);
    // A candidate that fits the first three bytes but not all eight is not a survivor.
    const twin = FIXTURE.three_byte_twin;
    const third = createKeyRecoveryChallenge({ key: bytes(twin.key_a_hex) });
    const other = keyFromBytes(bytes(twin.key_b_hex));
    expect(await third.oracles.survivors!([other.s1, [other.s2]])).toEqual([]);
  });

  it('three keystream bytes do not determine the key, and eight do', async () => {
    const twin = FIXTURE.three_byte_twin;
    expect(hex(streamOf(keyFromBytes(bytes(twin.key_a_hex)), 3))).toBe(twin.shared_first3_hex);
    expect(hex(streamOf(keyFromBytes(bytes(twin.key_b_hex)), 3))).toBe(twin.shared_first3_hex);
    expect(hex(streamOf(keyFromBytes(bytes(twin.key_a_hex)), KNOWN_BYTES))).toBe(twin.key_a_known_hex);
    expect(hex(streamOf(keyFromBytes(bytes(twin.key_b_hex)), KNOWN_BYTES))).toBe(twin.key_b_known_hex);
    expect(twin.key_a_known_hex).not.toBe(twin.key_b_known_hex);
    // The other key of the pair loses: it agrees with three bytes, not with eight.
    const game = createKeyRecoveryChallenge({ key: bytes(twin.key_a_hex) });
    const outcome = await game.finish(bytes(twin.key_b_hex));
    expect(outcome.won).toBe(false);
    expect(outcome.title).toBe('This key does not produce the known bytes');
  });

  it('the solution wins fresh games and the control loses', async () => {
    for (let round = 0; round < 2; round += 1) {
      const game = createKeyRecoveryChallenge();
      const answer = await solve(game.oracles);
      const outcome = await game.finish(answer);
      expect(outcome.won, outcome.detail).toBe(true);
      expect(outcome.title).toBe('Key recovered');
      expect(outcome.record).toMatchObject({ reproduces_known_bytes: true, reproduces_unseen_bytes: true });
      // Seeds asked about, then the candidates built from them: never more than half the budget.
      const used = (outcome.record as { oracle_inputs_used: number }).oracle_inputs_used;
      expect(used).toBeGreaterThan(0);
      expect(used).toBeLessThanOrEqual(2 * (SEED_MAX + 1));
      expect(outcome.queries.length).toBeLessThanOrEqual(1 + 2 * ((SEED_MAX + 1) / MAX_SEEDS_PER_CALL));
    }
    // The control is the same program without the subtraction that determines the other seed.
    const game = createKeyRecoveryChallenge();
    const outcome = await game.finish(await solve(game.oracles, { subtract: false }));
    expect(outcome.won).toBe(false);
    expect(outcome.title).toBe('This key does not produce the known bytes');
  }, 60_000);

  it('each win condition is judged on its own', () => {
    const first = bytes(FIXTURE.keys[2]!.key_hex);
    const other = bytes(FIXTURE.keys[3]!.key_hex);
    const known = bytes(FIXTURE.keys[2]!.known_hex);
    const unseen = bytes(FIXTURE.keys[2]!.unseen_hex);

    const both = evaluateRecovery(first, known, unseen);
    expect([both.reproducesKnown, both.reproducesUnseen, both.won]).toEqual([true, true, true]);

    // A key that agrees with the 32 checked bytes but not with the eight known ones: the two
    // halves of this pair come from two different keys, so only one condition can hold.
    const mixed = evaluateRecovery(first, bytes(FIXTURE.keys[3]!.known_hex), unseen);
    expect([mixed.reproducesKnown, mixed.reproducesUnseen, mixed.won]).toEqual([false, true, false]);

    const started = evaluateRecovery(first, known, bytes(FIXTURE.keys[3]!.unseen_hex));
    expect([started.reproducesKnown, started.reproducesUnseen, started.won]).toEqual([true, false, false]);

    const wrong = evaluateRecovery(other, known, unseen);
    expect([wrong.reproducesKnown, wrong.reproducesUnseen, wrong.won]).toEqual([false, false, false]);

    // Swapping the halves of the right key is not the right key.
    const swapped = Uint8Array.from([first[2]!, first[3]!, first[4]!, first[0]!, first[1]!]);
    expect(evaluateRecovery(swapped, known, unseen).won).toBe(false);
  });

  it('every explanation names the first condition that failed', () => {
    const key = bytes(FIRST.key_hex);
    const known = bytes(FIRST.known_hex);
    const unseen = bytes(FIRST.unseen_hex);
    const other = bytes(FIXTURE.keys[3]!.key_hex);

    const win = explainRecovery(evaluateRecovery(key, known, unseen), key);
    expect(win.title).toBe('Key recovered');
    expect(win.detail).toContain('reproduces the 8 bytes you were given and the next 32 bytes');
    expect(win.detail).toContain('65,536 guesses');

    const wrong = explainRecovery(evaluateRecovery(other, known, unseen), other);
    expect(wrong.title).toBe('This key does not produce the known bytes');
    expect(wrong.detail).toContain(FIXTURE.keys[3]!.known_hex);
    expect(wrong.detail).toContain('lowest byte first');

    const started = explainRecovery(evaluateRecovery(key, known, bytes(FIXTURE.keys[3]!.unseen_hex)), key);
    expect(started.title).toBe('This key fits the known bytes but not the next 32');
    expect(started.detail).toContain('agrees with the 8 bytes you were given and then goes its own way');
  });

  it('an answer that is not five bytes is an error, not a loss', async () => {
    const make = (): ReturnType<typeof createKeyRecoveryChallenge> => createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    expect(() => make().parseResult(bytes(FIRST.key_hex).slice(0, 4))).toThrow('must be exactly 5 bytes');
    expect(() => make().parseResult(bytes(`${FIRST.key_hex}00`))).toThrow('must be exactly 5 bytes');
    expect(() => make().parseResult(FIRST.key_hex)).toThrow('bytes.fromhex');
    expect(() => make().parseResult(1234)).toThrow('not as a number. Turn a number into bytes with value.to_bytes(5, "little")');
    expect(() => make().parseResult(undefined)).toThrow('must be a byte array');
    expect(() => make().parseResult([1, 2, 3, 4, 300])).toThrow('not a whole number from 0 to 255');
    expect(make().parseResult([1, 2, 3, 4, 5])).toEqual(Uint8Array.from([1, 2, 3, 4, 5]));
  });

  it('one call may ask about at most 2,048 seeds and 2,048 candidate keys', async () => {
    await expect(createKeyRecoveryChallenge().oracles.small_register!([0, MAX_SEEDS_PER_CALL + 1]))
      .rejects.toThrow('1 to 2048 seeds');
    await expect(createKeyRecoveryChallenge().oracles.small_register!([0, 0]))
      .rejects.toThrow('but you asked for 0');
    const many = Array.from({ length: MAX_CANDIDATES_PER_CALL + 1 }, () => 0);
    await expect(createKeyRecoveryChallenge().oracles.survivors!([0, many]))
      .rejects.toThrow('1 to 2048 candidate keys');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([0, []]))
      .rejects.toThrow('1 to 2048 candidate keys');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([0, 7]))
      .rejects.toThrow('the list of 25-bit seeds');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([0, [1, SECOND_SEED_MAX + 1]]))
      .rejects.toThrow('candidate 1 is not a whole number from 0 to 16777215');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([0.5, [1]]))
      .rejects.toThrow('the first seed must be a whole number');
  });

  it('seeds past the last seed of the 17-bit register are refused', async () => {
    await expect(createKeyRecoveryChallenge().oracles.small_register!([SEED_MAX - 1, 4]))
      .rejects.toThrow('run from 0 to 65535');
    await expect(createKeyRecoveryChallenge().oracles.small_register!([-1, 4]))
      .rejects.toThrow('run from 0 to 65535');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([SEED_MAX, [0, 0]]))
      .rejects.toThrow('run from 0 to 65535');
    await expect(createKeyRecoveryChallenge().oracles.survivors!([-1, [0]]))
      .rejects.toThrow('run from 0 to 65535');
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    expect(await game.oracles.small_register!([SEED_MAX, 1]))
      .toEqual([value(FIXTURE.register1_first3_hex[String(SEED_MAX)]!)]);
  });

  it('the counted budget is spent per input, not per call', async () => {
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    const blocks = BUDGET / MAX_SEEDS_PER_CALL - 1;
    for (let index = 0; index < blocks; index += 1) {
      await game.oracles.small_register!([0, MAX_SEEDS_PER_CALL]);
    }
    await game.oracles.survivors!([0, Array.from({ length: MAX_CANDIDATES_PER_CALL }, () => 0)]);
    // 128 blocks of 2,048 is the whole budget; one more input is refused.
    expect((blocks + 1) * MAX_SEEDS_PER_CALL).toBe(BUDGET);
    await expect(game.oracles.survivors!([0, [0]])).rejects.toThrow('262144 queries in total');
  }, 60_000);

  it('one game allows at most 512 calls to the two counted helpers together', async () => {
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    for (let call = 0; call < CALL_LIMIT / 2; call += 1) {
      await game.oracles.small_register!([call, 1]);
      await game.oracles.survivors!([call, [0]]);
    }
    await expect(game.oracles.survivors!([0, [0]])).rejects.toThrow(CALL_LIMIT_MESSAGE);
    expect(CALL_LIMIT_MESSAGE).toBe('This game allows at most 512 calls to oracle.small_register and oracle.survivors together. Put up to 2048 seeds or candidate keys into one call.');
  });

  it('the free calls to info and known are limited', async () => {
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    for (let call = 0; call < PUBLIC_LIMIT; call += 1) await game.oracles.known!([]);
    await expect(game.oracles.info!([])).rejects.toThrow('at most 32 calls to its public helper oracles');
  });

  it('every game draws a new key', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < 12; round += 1) {
      const game = createKeyRecoveryChallenge();
      seen.add(hex((await game.oracles.known!([])) as Uint8Array));
    }
    expect(seen.size).toBe(12);
    // A fixed key is only for tests: two games made with one stay equal.
    const first = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    const second = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    expect(hex((await first.oracles.known!([])) as Uint8Array)).toBe(hex((await second.oracles.known!([])) as Uint8Array));
  });

  it('the finished game records what happened', async () => {
    const game = createKeyRecoveryChallenge({ key: bytes(FIRST.key_hex) });
    await game.oracles.small_register!([0, 10]);
    await game.oracles.survivors!([0, [1]]);
    const outcome = await game.finish(bytes(FIXTURE.keys[3]!.key_hex));
    expect(outcome.record).toEqual({
      exercise: 'key-recovery',
      known_bytes: FIRST.known_hex,
      returned_key: FIXTURE.keys[3]!.key_hex,
      reproduces_known_bytes: false,
      reproduces_unseen_bytes: false,
      unseen_bytes_checked: UNSEEN_BYTES,
      oracle_inputs_used: 11,
      oracle_input_budget: BUDGET,
    });
    expect(outcome.queries.map((query) => query.method)).toEqual(['small_register', 'survivors']);
  });

  it('the lab generator this game judges with is the one on the page', () => {
    // generate() is the page's own function: the same key gives the same bytes here.
    const key = keyFromBytes(bytes(FIRST.key_hex));
    expect(generate(key, 8).map((frame) => frame.z)).toEqual(Array.from(bytes(FIRST.known_hex)));
    expect(FIXTURE.construction).toMatchObject({ register1_bits: 17, register2_bits: 25, key_bits: 40 });
    expect(FIXTURE.register1_period).toBe(2 ** 17 - 1);
  });
});
