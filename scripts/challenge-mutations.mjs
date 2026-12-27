/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/key-recovery.ts';
export const testFile = 'src/challenge/key-recovery.test.ts';

const contract = 'the contract constants and what info() discloses';
const handout = 'the game hands out eight known bytes and keeps 32 more, exactly as the fixture says';
const register = 'small_register returns the first three output bytes of the 17-bit register';
const conditions = 'each win condition is judged on its own';
const explained = 'every explanation names the first condition that failed';
const answer = 'an answer that is not five bytes is an error, not a loss';
const perCall = 'one call may ask about at most 2,048 seeds and 2,048 candidate keys';
const survivors = 'survivors names the candidate keys that reproduce every known byte';
const seedRange = 'seeds past the last seed of the 17-bit register are refused';
const budget = 'the counted budget is spent per input, not per call';
const freeCalls = 'the free calls to info and known are limited';
const callLimit = 'one game allows at most 512 calls to the two counted helpers together';
const newGame = 'every game draws a new key';
const record = 'the finished game records what happened';

export const mutations = [
  // The two win conditions, each dropped or loosened on its own.
  { name: 'the known bytes are dropped from the win', owner: conditions,
    before: 'won: reproducesKnown && reproducesUnseen,',
    after: 'won: reproducesUnseen,' },
  { name: 'the unseen bytes are dropped from the win', owner: conditions,
    before: 'won: reproducesKnown && reproducesUnseen,',
    after: 'won: reproducesKnown,' },
  { name: 'the unseen bytes are compared to the start of the keystream', owner: conditions,
    before: 'const reproducesUnseen = unseen.every((byte, index) => stream[known.length + index] === byte);',
    after: 'const reproducesUnseen = unseen.every((byte, index) => stream[index] === byte);' },

  // What one game hands out and keeps back.
  { name: 'one known byte fewer than the card says', owner: handout,
    before: 'export const KNOWN_BYTES = 8;',
    after: 'export const KNOWN_BYTES = 7;' },
  { name: 'half the unseen bytes are checked', owner: handout,
    before: 'export const UNSEEN_BYTES = 32;',
    after: 'export const UNSEEN_BYTES = 16;' },
  { name: 'the kept-back bytes are the known ones again', owner: handout,
    before: 'return { known: stream.slice(0, KNOWN_BYTES), unseen: stream.slice(KNOWN_BYTES) };',
    after: 'return { known: stream.slice(0, KNOWN_BYTES), unseen: stream.slice(0, UNSEEN_BYTES) };' },
  { name: 'the three seed bytes are read in the wrong order', owner: handout,
    before: 'return { s1: bytes[0] | (bytes[1] << 8), s2: bytes[2] | (bytes[3] << 8) | (bytes[4] << 16) };',
    after: 'return { s1: bytes[0] | (bytes[1] << 8), s2: bytes[4] | (bytes[3] << 8) | (bytes[2] << 16) };' },
  { name: 'every game keeps the same key', owner: newGame,
    before: 'const keyBytes = options.key ?? globalThis.crypto.getRandomValues(new Uint8Array(KEY_BYTES));',
    after: 'const keyBytes = options.key ?? Uint8Array.from([1, 2, 3, 4, 5]);' },

  // The public helper that clocks the small register.
  { name: 'the helper answers with the large register instead', owner: register,
    before: '    .reduce((value, frame, index) => value + frame.x * 256 ** index, 0);',
    after: '    .reduce((value, frame, index) => value + frame.y * 256 ** index, 0);' },
  { name: 'the helper reads its bytes highest first', owner: register,
    before: '  return generate({ s1: seed, s2: 0 }, REGISTER1_OUTPUT_BYTES)',
    after: '  return generate({ s1: seed, s2: 0 }, REGISTER1_OUTPUT_BYTES).reverse()' },
  { name: 'the helper returns one output byte fewer', owner: register,
    before: 'export const REGISTER1_OUTPUT_BYTES = 3;',
    after: 'export const REGISTER1_OUTPUT_BYTES = 2;' },

  // What info() may disclose, and the free calls.
  { name: 'info() also tells the key', owner: contract,
    before: '            key_bytes: KEY_BYTES,',
    after: '            key_bytes: KEY_BYTES,\n            key: hexString(keyBytes),' },
  { name: 'info() accepts an argument', owner: contract,
    before: '  if (!empty) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`);',
    after: '  if (!empty && false) throw new Error(`Call oracle.${name}() with nothing between the parentheses.`);' },
  { name: 'more free calls than the card says', owner: freeCalls,
    before: 'export const PUBLIC_LIMIT = 32;',
    after: 'export const PUBLIC_LIMIT = 33;' },

  // The limits of the counted helpers.
  { name: 'a bigger counted budget than the card says', owner: contract,
    before: 'export const BUDGET = 262_144;',
    after: 'export const BUDGET = 16_777_216;' },
  { name: 'seeds cost one query a call instead of one each', owner: budget,
    before: '        cost: (argument: unknown): number => readSeedRange(argument).count,',
    after: '        cost: (): number => 1,' },
  { name: 'candidate keys cost one query a call instead of one each', owner: budget,
    before: '        cost: (argument: unknown): number => readCandidates(argument).seconds.length,',
    after: '        cost: (): number => 1,' },
  { name: 'one call may ask about every seed', owner: perCall,
    before: 'export const MAX_SEEDS_PER_CALL = 2048;',
    after: 'export const MAX_SEEDS_PER_CALL = 4096;' },
  { name: 'one call may send far more candidate keys', owner: perCall,
    before: 'export const MAX_CANDIDATES_PER_CALL = 2048;',
    after: 'export const MAX_CANDIDATES_PER_CALL = 4096;' },
  { name: 'a candidate seed may be larger than the register', owner: perCall,
    before: '    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > SECOND_SEED_MAX) {',
    after: '    if (!Number.isInteger(value) || (value as number) < 0) {' },
  { name: 'survivors names every candidate, not the ones that fit', owner: survivors,
    before: '            if (known.every((byte, place) => stream[place] === byte)) places.push(index);',
    after: '            places.push(index);' },
  { name: 'survivors pairs each seed with the wrong candidate', owner: survivors,
    before: '            const stream = streamOf({ s1: first + index, s2: seconds[index]! }, KNOWN_BYTES);',
    after: '            const stream = streamOf({ s1: first, s2: seconds[index]! }, KNOWN_BYTES);' },
  { name: 'seeds may run past the last one', owner: seedRange,
    before: 'if (firstSeed < 0 || firstSeed + seeds - 1 > SEED_MAX) {',
    after: 'if (firstSeed < 0) {' },
  { name: 'the 17-bit register is given 17 free bits', owner: seedRange,
    before: 'export const SEED_MAX = 65535;',
    after: 'export const SEED_MAX = 131071;' },

  // Wrong answers must be errors, never losses or wins.
  { name: 'an answer of any length is accepted', owner: answer,
    before: "return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });",
    after: "return readBytes(raw, 'recover(oracle)', { min: 1 });" },
  { name: 'hexadecimal text is not named as the mistake', owner: answer,
    before: "  if (typeof raw === 'string') {",
    after: "  if (false && typeof raw === 'string') {" },

  // What the student is told afterwards.
  { name: 'the explanation checks the unseen bytes first', owner: explained,
    before: '  if (!result.reproducesKnown) {',
    after: '  if (!result.reproducesUnseen) {' },
  { name: 'the winning title is different from the kit', owner: explained,
    before: "    title: 'Key recovered',",
    after: "    title: 'Recovered the key'," },
  { name: 'the record does not count the seeds asked about', owner: record,
    before: '          inputsUsed += count;',
    after: '          inputsUsed += 0;' },
  { name: 'the record does not count the candidate keys sent', owner: record,
    before: '          inputsUsed += seconds.length;',
    after: '          inputsUsed += 0;' },

  // Added in review: the game's own call limit, and checks that had no mistake of their own.
  { name: 'more counted calls than the card says', owner: callLimit,
    before: 'export const CALL_LIMIT = 512;',
    after: 'export const CALL_LIMIT = 1024;' },
  { name: 'calls to small_register are not counted against the call limit', owner: callLimit,
    before: '          countCall();\n          const { first, count } = readSeedRange(argument);',
    after: '          const { first, count } = readSeedRange(argument);' },
  { name: 'calls to survivors are not counted against the call limit', owner: callLimit,
    before: '          countCall();\n          const { first, seconds } = readCandidates(argument);',
    after: '          const { first, seconds } = readCandidates(argument);' },
  { name: 'survivors compares only the first three known bytes', owner: survivors,
    before: '            if (known.every((byte, place) => stream[place] === byte)) places.push(index);',
    after: '            if (known.slice(0, 3).every((byte, place) => stream[place] === byte)) places.push(index);' },
  { name: 'survivors accepts a negative first seed', owner: seedRange,
    before: '  if (firstSeed < 0 || firstSeed + seconds.length - 1 > SEED_MAX) {',
    after: '  if (firstSeed + seconds.length - 1 > SEED_MAX) {' },
  { name: 'small_register accepts a count of zero', owner: perCall,
    before: '  if (seeds < 1 || seeds > MAX_SEEDS_PER_CALL) {',
    after: '  if (seeds > MAX_SEEDS_PER_CALL) {' },
  { name: 'survivors accepts a first seed that is not a whole number', owner: perCall,
    before: '  if (!Number.isInteger(first)) {',
    after: '  if (false) {' },
  { name: 'a number is not named as the mistake', owner: answer,
    before: "  if (typeof raw === 'number') {",
    after: "  if (false && typeof raw === 'number') {" },
];
