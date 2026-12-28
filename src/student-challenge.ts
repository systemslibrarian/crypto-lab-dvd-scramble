import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import keyRecoverySolution from '../python/solutions/key_recovery.py?raw';
import keyRecoveryStarter from '../python/starters/key_recovery.py?raw';
import {
  BUDGET,
  CALL_LIMIT,
  KEY_BYTES,
  KNOWN_BYTES,
  MAX_CANDIDATES_PER_CALL,
  MAX_SEEDS_PER_CALL,
  PUBLIC_LIMIT,
  REGISTER1_BITS,
  REGISTER1_OUTPUT_BYTES,
  REGISTER2_BITS,
  SEED_MAX,
  UNSEEN_BYTES,
  createKeyRecoveryChallenge,
} from './challenge/key-recovery';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return new Uint8Array(5); }';

const SEEDS = (SEED_MAX + 1).toLocaleString('en-US');

const READING = [
  {
    href: 'https://insecure.org/news/cryptanalysis_of_contents_scrambling_system.htm',
    label: 'Stevenson, Cryptanalysis of Contents Scrambling System (1999), section 2: this attack',
  },
  {
    href: 'https://doi.org/10.1109/tit.2009.2021316',
    label: 'Pasalic, On Guess and Determine Cryptanalysis of LFSR-Based Stream Ciphers',
  },
];

export const keyRecovery: StudentExercise<Uint8Array> = {
  id: 'dvd-key-recovery',
  label: 'Recover the 40-bit key from eight keystream bytes',
  description:
    'The generator adds the bytes of a small register and a large one. Guess the small register, and the keystream tells you the large one.',
  inputHint: `Return the key as exactly ${KEY_BYTES} bytes: two bytes for the ${REGISTER1_BITS}-bit register's seed, then three bytes for the ${REGISTER2_BITS}-bit register's seed, each lowest byte first.`,
  apiHint: `def recover(oracle) -> bytes. oracle.info() returns the numbers of this game. oracle.known() returns the ${KNOWN_BYTES} known keystream bytes. oracle.small_register(first_seed, count) returns the first ${REGISTER1_OUTPUT_BYTES} output bytes of the ${REGISTER1_BITS}-bit register alone, read as one number, for up to ${MAX_SEEDS_PER_CALL} seeds in a row. oracle.survivors(first_seed, second_seeds) names which of up to ${MAX_CANDIDATES_PER_CALL} candidate keys reproduce all ${KNOWN_BYTES} known bytes.`,
  metric: {
    kind: 'recovery',
    explanation: `Success is the share of fresh games you won. A game counts as won only when the key your program returns makes the ${KNOWN_BYTES} keystream bytes you were given and the ${UNSEEN_BYTES} bytes after them, which your program never sees. The result is about this lab's teaching model of the CSS generator and about nothing else.`,
  },
  card: {
    construction: `A ${REGISTER1_BITS}-bit register with taps 14 and 0 is seeded from the first two key bytes; a ${REGISTER2_BITS}-bit register with taps 12, 4, 3 and 0 is seeded from the other three. The top bit of each one is forced to 1, so the key is 40 bits. Both are clocked eight times for every output byte, lowest bit first, and the two bytes are added with the carry kept for the next byte. This is the variant on this page, not a DVD player: it holds no real player key, disk key or title key.`,
    game: `A new 40-bit key is drawn. You receive the first ${KNOWN_BYTES} keystream bytes it makes. Return the key itself, as ${KEY_BYTES} bytes. You win when your key makes those ${KNOWN_BYTES} bytes and the next ${UNSEEN_BYTES} bytes, which your program never sees.`,
    budget: `oracle.info() and oracle.known() are free, ${PUBLIC_LIMIT} calls a game. Seeds asked of oracle.small_register and candidate keys sent to oracle.survivors share one budget of ${BUDGET.toLocaleString('en-US')} inputs a game, four times the ${SEEDS} seeds of the ${REGISTER1_BITS}-bit register. Ask in batches: one game allows at most ${CALL_LIMIT} calls to these two helpers together, and the worked answer makes at most 64.`,
    predict: `Before you run anything, work out two numbers: how many keys a program that only guesses would have to try, and how many guesses this attack needs.`,
    notes: [
      `The seeds of the ${REGISTER1_BITS}-bit register run from 0 to ${SEED_MAX}: its top bit is forced, so 16 bits are free.`,
      `Stevenson's report describes the attack with six known bytes. This game hands out ${KNOWN_BYTES}, so that almost always only the right key survives and your measured rate is about the attack, not about a lucky choice between two candidates.`,
    ],
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: {
    starter: keyRecoveryStarter,
    apiHint: `def recover(oracle) -> bytes, exactly ${KEY_BYTES} bytes. oracle.info() returns the numbers of this game. oracle.known() returns the ${KNOWN_BYTES} known keystream bytes. oracle.small_register(first_seed, count) returns a list of numbers: for each seed from first_seed to first_seed + count - 1, at most ${MAX_SEEDS_PER_CALL} a call, the first ${REGISTER1_OUTPUT_BYTES} output bytes of the ${REGISTER1_BITS}-bit register alone, read lowest byte first. oracle.survivors(first_seed, second_seeds) takes a seed of the ${REGISTER1_BITS}-bit register and a list of at most ${MAX_CANDIDATES_PER_CALL} seeds of the ${REGISTER2_BITS}-bit register, one for each seed counted up from first_seed, and returns the positions of the candidate keys whose keystream reproduces all ${KNOWN_BYTES} known bytes. Read and write every number lowest byte first.`,
  },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: keyRecoverySolution,
    title: 'Guess the small register, subtract, then confirm',
    prediction: 'Every fresh game is won: 100% success.',
    explanation: `For the first three bytes the carried addition is one addition modulo 2 to the 24th, and the first 24 bits the large register puts out are its seed. So for every guess of the small register, the three known bytes minus that guess's own three bytes give the large register's seed exactly. That turns ${SEEDS} guesses into ${SEEDS} whole keys, each of which already fits the first three bytes; the remaining five known bytes almost always leave only the right one, and that is the one oracle.survivors names. The work is 2 to the 16th, not 2 to the 40th: only the small register is guessed, the large one is computed, and no byte of the key is read anywhere. A cipher resists this when a guess of one part does not determine the rest: either the parts are combined by something you cannot undo byte by byte, or each part is far too large to guess. According to Boneh and Shoup's textbook, the deployed CSS generator moved the forced bits and dropped early output bytes, which changes neither of those two things.`,
  },
  createGame: () => createKeyRecoveryChallenge(),
};

export function mountDvdScrambleChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [keyRecovery],
    kind: 'Recover',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: "Recover the whole 40-bit key of this lab's generator from eight keystream bytes.",
    intro:
      'Exhibit 2 above runs this attack for you. Now you write it yourself in Python and measure how often it works. Your program receives eight keystream bytes of a new key and must return the key that made them. It may clock the small register for any seed it likes, and it may ask whether keys it invents make the known bytes.',
    rules: `Every game draws a new 40-bit key with the browser's own random generator. You win a game when the key you return makes the ${KNOWN_BYTES} keystream bytes you were given and the ${UNSEEN_BYTES} bytes after them, which your program never sees. An exception, a wrong return type, a broken limit or a timeout stops the run as an error. An error is never counted as a win.`,
    runtimeHint:
      'Every game starts your program again from the beginning, with a new key. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'This shows which seeds and which candidate keys your program asked about, and what the generator answered. A batched call shows its first and last values and how many there were. The key of the game is never sent to your program.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Write down how many keys a program that only guesses would have to try, and how many guesses the attack needs.',
        'Run the starter without changing it. It returns five zero bytes. Say in one sentence why it loses.',
        'Ask the oracle for the first three output bytes of the small register for a few seeds, and compare them with the three known bytes by hand.',
        'Write the attack, run ten games, and compare your measured success with your prediction.',
        'Name the one property of the byte adder that lets a guess of the small register determine the large one.',
      ],
      handIn: 'Hand in your program, the exported results and one sentence that answers the last step.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'dvd-scramble-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'dvd-scramble-challenge.json',
  });
}
