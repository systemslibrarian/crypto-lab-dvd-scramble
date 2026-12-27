/**
 * Challenge game: recover the whole 40-bit key of this lab's CSS generator from eight
 * known keystream bytes.
 *
 * Every game draws a new 40-bit key with `crypto.getRandomValues`, exactly as the page's
 * exhibits do, and keeps it. The student's program sees the first eight keystream bytes,
 * may clock the 17-bit register on its own for any seed, and may run the generator on
 * candidate keys. The answer is judged with the lab's own `generate`: the returned key must
 * reproduce the eight known bytes and the 32 bytes that follow them, which the program never
 * saw. Nothing here re-implements the generator.
 *
 * Attack: Frank A. Stevenson, Cryptanalysis of Contents Scrambling System, 8 November 1999,
 * section 2 ("a trivial 2^16 attack is possible with output bytes known for i = {1,2,3,4,5,6}").
 */

import {
  createBudgetedGame,
  hexString,
  readBytes,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { generate, type Key } from '../css/css';

/** The key is five bytes: two for the small register's seed, three for the large one's. */
export const KEY_BYTES = 5;
/** Keystream bytes the game hands out. */
export const KNOWN_BYTES = 8;
/** Keystream bytes after them that the answer must also reproduce. */
export const UNSEEN_BYTES = 32;
/** Output bytes `small_register` returns for one seed. */
export const REGISTER1_OUTPUT_BYTES = 3;
/** The registers of this lab's generator. */
export const REGISTER1_BITS = 17;
export const REGISTER2_BITS = 25;
/** The largest seed of the 17-bit register: its top bit is forced, so 16 bits are free. */
export const SEED_MAX = 65535;
/** Seeds in one `small_register` call. */
export const MAX_SEEDS_PER_CALL = 2048;
/** Candidate keys in one `survivors` call. */
export const MAX_CANDIDATES_PER_CALL = 2048;
/** The largest seed of the 25-bit register: its top bit is forced, so 24 bits are free. */
export const SECOND_SEED_MAX = 0xffffff;
/** Counted inputs in one game: seeds and candidate keys together. */
export const BUDGET = 262_144;
/** Free calls to `info` and `known` in one game. */
export const PUBLIC_LIMIT = 32;
/**
 * Calls to `small_register` and `survivors` together in one game. The page's Python runner
 * stops any program after 1,024 oracle calls with a message of its own, so this game says it
 * first, in its own words, and the kit says the same.
 */
export const CALL_LIMIT = 512;

/** The game's message when a program makes one call too many. The kit uses the same words. */
export const CALL_LIMIT_MESSAGE = `This game allows at most ${CALL_LIMIT} calls to oracle.small_register and oracle.survivors together. Put up to ${MAX_SEEDS_PER_CALL} seeds or candidate keys into one call.`;

export interface RecoveryEvaluation {
  /** The keystream of the returned key starts with the bytes the game gave out. */
  readonly reproducesKnown: boolean;
  /** It continues with the bytes the program never saw. */
  readonly reproducesUnseen: boolean;
  readonly won: boolean;
  readonly stream: Uint8Array;
}

/** The five answer bytes as this lab's key: bytes 1-2 then bytes 3-5, each little-endian. */
export function keyFromBytes(bytes: Uint8Array): Key {
  return { s1: bytes[0] | (bytes[1] << 8), s2: bytes[2] | (bytes[3] << 8) | (bytes[4] << 16) };
}

/** `count` keystream bytes of one key, from the lab's own generator. */
export function streamOf(key: Key, count: number): Uint8Array {
  return Uint8Array.from(generate(key, count), (frame) => frame.z);
}

/** The first output bytes of the 17-bit register alone, read as one number, lowest byte first. */
export function registerValue(seed: number): number {
  return generate({ s1: seed, s2: 0 }, REGISTER1_OUTPUT_BYTES)
    .reduce((value, frame, index) => value + frame.x * 256 ** index, 0);
}

/** The first bytes go to the student; the ones after them are kept back for the check. */
export function splitStream(stream: Uint8Array): { readonly known: Uint8Array; readonly unseen: Uint8Array } {
  return { known: stream.slice(0, KNOWN_BYTES), unseen: stream.slice(KNOWN_BYTES) };
}

/** State each win condition separately, judged with the lab's real generator. */
export function evaluateRecovery(answer: Uint8Array, known: Uint8Array, unseen: Uint8Array): RecoveryEvaluation {
  const stream = streamOf(keyFromBytes(answer), known.length + unseen.length);
  const reproducesKnown = known.every((byte, index) => stream[index] === byte);
  const reproducesUnseen = unseen.every((byte, index) => stream[known.length + index] === byte);
  return { reproducesKnown, reproducesUnseen, won: reproducesKnown && reproducesUnseen, stream };
}

/** One plain sentence, naming the first condition that failed. */
export function explainRecovery(
  result: RecoveryEvaluation,
  answer: Uint8Array,
): { readonly title: string; readonly detail: string } {
  if (!result.reproducesKnown) {
    return {
      title: 'This key does not produce the known bytes',
      detail: `The key ${hexString(answer)} makes the keystream ${hexString(result.stream.slice(0, KNOWN_BYTES))}, and the game gave you different bytes. Read the five bytes as two for the 17-bit register's seed and three for the 25-bit register's seed, lowest byte first.`,
    };
  }
  if (!result.reproducesUnseen) {
    return {
      title: `This key fits the known bytes but not the next ${UNSEEN_BYTES}`,
      detail: `Another key can agree with a short piece of keystream by chance. This one agrees with the ${KNOWN_BYTES} bytes you were given and then goes its own way, so it is not the key of this game.`,
    };
  }
  return {
    title: 'Key recovered',
    detail: `The key ${hexString(answer)} reproduces the ${KNOWN_BYTES} bytes you were given and the next ${UNSEEN_BYTES} bytes, which your program never saw. A 40-bit key fell to at most ${(SEED_MAX + 1).toLocaleString('en-US')} guesses of its 16-bit part.`,
  };
}

function requireNoArgument(argument: unknown, name: string): void {
  const empty = argument === null || argument === undefined || (Array.isArray(argument) && argument.length === 0);
  if (!empty) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`);
}

/** `small_register(first_seed, count)`: two whole numbers inside the 16-bit seed range. */
export function readSeedRange(argument: unknown): { readonly first: number; readonly count: number } {
  if (!Array.isArray(argument) || argument.length !== 2) {
    throw new Error('Call oracle.small_register(first_seed, count) with two whole numbers: the first seed and how many seeds in a row you want.');
  }
  const [first, count] = argument as [unknown, unknown];
  if (!Number.isInteger(first) || !Number.isInteger(count)) {
    throw new Error('oracle.small_register(first_seed, count) takes two whole numbers.');
  }
  const firstSeed = first as number;
  const seeds = count as number;
  if (seeds < 1 || seeds > MAX_SEEDS_PER_CALL) {
    throw new Error(`oracle.small_register: one call may ask for 1 to ${MAX_SEEDS_PER_CALL} seeds, but you asked for ${seeds}.`);
  }
  if (firstSeed < 0 || firstSeed + seeds - 1 > SEED_MAX) {
    throw new Error(`oracle.small_register: the seeds of the ${REGISTER1_BITS}-bit register run from 0 to ${SEED_MAX}, so first_seed ${firstSeed} with count ${seeds} reaches past the last seed.`);
  }
  return { first: firstSeed, count: seeds };
}

/** `survivors(first_seed, second_seeds)`: one run of 17-bit seeds and a 25-bit seed for each. */
export function readCandidates(argument: unknown): { readonly first: number; readonly seconds: readonly number[] } {
  if (!Array.isArray(argument) || argument.length !== 2 || !Array.isArray(argument[1])) {
    throw new Error('Call oracle.survivors(first_seed, second_seeds) with the first seed of the 17-bit register and the list of 25-bit seeds you worked out for it.');
  }
  const first = argument[0] as unknown;
  const seconds = argument[1] as unknown[];
  if (!Number.isInteger(first)) {
    throw new Error('oracle.survivors(first_seed, second_seeds): the first seed must be a whole number.');
  }
  if (seconds.length < 1 || seconds.length > MAX_CANDIDATES_PER_CALL) {
    throw new Error(`oracle.survivors: one call takes 1 to ${MAX_CANDIDATES_PER_CALL} candidate keys, but you sent ${seconds.length}.`);
  }
  const firstSeed = first as number;
  if (firstSeed < 0 || firstSeed + seconds.length - 1 > SEED_MAX) {
    throw new Error(`oracle.survivors: the seeds of the ${REGISTER1_BITS}-bit register run from 0 to ${SEED_MAX}, so first_seed ${firstSeed} with ${seconds.length} candidates reaches past the last seed.`);
  }
  for (let index = 0; index < seconds.length; index += 1) {
    const value = seconds[index];
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > SECOND_SEED_MAX) {
      throw new Error(`oracle.survivors: candidate ${index} is not a whole number from 0 to ${SECOND_SEED_MAX}, the seeds of the ${REGISTER2_BITS}-bit register.`);
    }
  }
  return { first: firstSeed, seconds: seconds as number[] };
}

/** Read the answer: the 40-bit key as exactly five bytes. */
export function readKey(raw: unknown): Uint8Array {
  if (typeof raw === 'string') {
    throw new Error(`recover(oracle) must return the key as ${KEY_BYTES} bytes, not as text. Turn hexadecimal text into bytes with bytes.fromhex(text).`);
  }
  if (typeof raw === 'number') {
    throw new Error(`recover(oracle) must return the key as ${KEY_BYTES} bytes, not as a number. Turn a number into bytes with value.to_bytes(${KEY_BYTES}, "little").`);
  }
  return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });
}

export interface KeyRecoveryOptions {
  /** A fixed key, for tests only. Real games always draw a new one. */
  readonly key?: Uint8Array;
}

/** One fresh game for the browser Challenge. */
export function createKeyRecoveryChallenge(options: KeyRecoveryOptions = {}): StudentGame<Uint8Array> {
  const keyBytes = options.key ?? globalThis.crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const { known, unseen } = splitStream(streamOf(keyFromBytes(keyBytes), KNOWN_BYTES + UNSEEN_BYTES));
  let inputsUsed = 0;
  let calls = 0;
  const countCall = (): void => {
    calls += 1;
    if (calls > CALL_LIMIT) throw new Error(CALL_LIMIT_MESSAGE);
  };

  return createBudgetedGame<Uint8Array>({
    budget: BUDGET,
    publicLimit: PUBLIC_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          requireNoArgument(argument, 'info');
          return {
            key_bytes: KEY_BYTES,
            known_bytes: KNOWN_BYTES,
            unseen_bytes_checked: UNSEEN_BYTES,
            register1_bits: REGISTER1_BITS,
            register2_bits: REGISTER2_BITS,
            register1_output_bytes: REGISTER1_OUTPUT_BYTES,
            seed_max: SEED_MAX,
            max_seeds_per_call: MAX_SEEDS_PER_CALL,
            max_candidates_per_call: MAX_CANDIDATES_PER_CALL,
            second_seed_max: SECOND_SEED_MAX,
            input_budget: BUDGET,
            call_limit: CALL_LIMIT,
            public_calls: PUBLIC_LIMIT,
          };
        },
      },
      known: {
        counted: false,
        run(argument: unknown): WireValue {
          requireNoArgument(argument, 'known');
          return known.slice();
        },
      },
      small_register: {
        counted: true,
        cost: (argument: unknown): number => readSeedRange(argument).count,
        run(argument: unknown): WireValue {
          countCall();
          const { first, count } = readSeedRange(argument);
          inputsUsed += count;
          const out: number[] = [];
          for (let seed = first; seed < first + count; seed += 1) out.push(registerValue(seed));
          return out;
        },
      },
      survivors: {
        counted: true,
        cost: (argument: unknown): number => readCandidates(argument).seconds.length,
        run(argument: unknown): WireValue {
          countCall();
          const { first, seconds } = readCandidates(argument);
          inputsUsed += seconds.length;
          const places: number[] = [];
          for (let index = 0; index < seconds.length; index += 1) {
            const stream = streamOf({ s1: first + index, s2: seconds[index]! }, KNOWN_BYTES);
            if (known.every((byte, place) => stream[place] === byte)) places.push(index);
          }
          return places;
        },
      },
    },
    parseResult: readKey,
    judge(answer: Uint8Array): KitJudgement {
      const result = evaluateRecovery(answer, known, unseen);
      return {
        won: result.won,
        ...explainRecovery(result, answer),
        record: {
          exercise: 'key-recovery',
          known_bytes: hexString(known),
          returned_key: hexString(answer),
          reproduces_known_bytes: result.reproducesKnown,
          reproduces_unseen_bytes: result.reproducesUnseen,
          unseen_bytes_checked: UNSEEN_BYTES,
          oracle_inputs_used: inputsUsed,
          oracle_input_budget: BUDGET,
        },
      };
    },
  });
}
