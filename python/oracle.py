"""The DVD Scramble game: recover a 40-bit key from eight keystream bytes.

Every game draws a new 40-bit key and gives you the first eight bytes that this lab's
generator makes from it. You return the key. You win when your key reproduces those eight
bytes and the next 32 bytes, which your program never sees.

This file is a separate Python version of the game on the page. It uses only the Python
standard library. The generator is the one the page draws: a 17-bit register seeded from
the first two key bytes and a 25-bit register seeded from the other three, each clocked
eight times for every output byte, their two bytes added with the carry kept for the next
byte. This is Boneh-Shoup v0.6 section 3.8's teaching variant of CSS; it is not a DVD
player and holds no real CSS key of any kind.
"""

import secrets
from collections import namedtuple

EXERCISES = ("key-recovery",)

KEY_BYTES = 5
KNOWN_BYTES = 8
UNSEEN_BYTES = 32
REGISTER1_OUTPUT_BYTES = 3
REGISTER1_BITS = 17
REGISTER2_BITS = 25
REGISTER1_TAPS = (14, 0)
REGISTER2_TAPS = (12, 4, 3, 0)
SEED_MAX = 65535
MAX_SEEDS_PER_CALL = 2048
MAX_CANDIDATES_PER_CALL = 2048
SECOND_SEED_MAX = 0xFFFFFF
BUDGET = 262_144
PUBLIC_LIMIT = 32
CALL_LIMIT = 512

CALL_LIMIT_MESSAGE = (
    f"This game allows at most {CALL_LIMIT} calls to oracle.small_register and oracle.survivors "
    f"together. Put up to {MAX_SEEDS_PER_CALL} seeds or candidate keys into one call."
)

STREAM_BYTES = KNOWN_BYTES + UNSEEN_BYTES

Result = namedtuple("Result", "won title detail record")


def register_output(state, size, taps, count):
    """The first `count` output BYTES of one register, as a little-endian integer.

    One clock puts out the lowest bit, exclusive-ors the tapped bits into the top cell and
    shifts right, which is what the page's `step` does.
    """
    value = 0
    for index in range(8 * count):
        value |= (state & 1) << index
        feedback = 0
        for tap in taps:
            feedback ^= (state >> tap) & 1
        state = (state >> 1) | (feedback << (size - 1))
    return value


def _tables(size, taps, seed_bits, count):
    """Every output bit is an exclusive-or of seed bits, so one byte of seed is one table.

    The tables are built by running `register_output` on the single-bit states, so they
    cannot drift away from it; `tests/test_kit.py` checks both routes against each other.
    """
    basis = [register_output(1 << bit, size, taps, count) for bit in range(size)]
    tables = []
    for byte in range((seed_bits + 7) // 8):
        table = [0] * 256
        for value in range(1, 256):
            lowest = value & -value
            table[value] = table[value ^ lowest] ^ basis[byte * 8 + lowest.bit_length() - 1]
        tables.append(table)
    return basis[size - 1], tables  # the forced top bit contributes on its own


_BASE1, _TABLES1 = _tables(REGISTER1_BITS, REGISTER1_TAPS, 16, STREAM_BYTES)
_BASE2, _TABLES2 = _tables(REGISTER2_BITS, REGISTER2_TAPS, 24, STREAM_BYTES)


def _register1(seed):
    return _BASE1 ^ _TABLES1[0][seed & 255] ^ _TABLES1[1][seed >> 8]


def _register2(seed):
    return _BASE2 ^ _TABLES2[0][seed & 255] ^ _TABLES2[1][(seed >> 8) & 255] ^ _TABLES2[2][seed >> 16]


def seeds_of(key):
    """The five key bytes as the two register seeds, each read lowest byte first."""
    if len(key) != KEY_BYTES:
        raise ValueError(f"a key is {KEY_BYTES} bytes, not {len(key)}")
    return int.from_bytes(key[:2], "little"), int.from_bytes(key[2:], "little")


def keystream_bytes(key, count=STREAM_BYTES):
    """`count` keystream bytes of one key.

    Carrying the sum from one byte to the next is the same as adding the two byte streams
    as one integer, so the whole run is one addition.
    """
    first, second = seeds_of(key)
    total = (_register1(first) + _register2(second)) % (1 << (8 * count))
    return total.to_bytes(count, "little")


def register1_value(seed, count=REGISTER1_OUTPUT_BYTES):
    """The first `count` output bytes of the 17-bit register on its own, as one number."""
    return _register1(seed) % (1 << (8 * count))


def evaluate(answer, known, unseen):
    """State each win condition separately."""
    stream = keystream_bytes(answer, len(known) + len(unseen))
    return (
        stream[: len(known)] == bytes(known),
        stream[len(known):] == bytes(unseen),
        stream,
    )


def judge(answer, known, unseen):
    """The same verdict and the same titles as the page, naming the first failure."""
    fits_known, fits_unseen, stream = evaluate(answer, known, unseen)
    record = {
        "exercise": EXERCISES[0],
        "known_bytes": bytes(known).hex(),
        "returned_key": bytes(answer).hex(),
        "reproduces_known_bytes": fits_known,
        "reproduces_unseen_bytes": fits_unseen,
        "unseen_bytes_checked": UNSEEN_BYTES,
    }
    if not fits_known:
        return Result(
            False,
            "This key does not produce the known bytes",
            f"The key {bytes(answer).hex()} makes the keystream {stream[:KNOWN_BYTES].hex()}, "
            "and the game gave you different bytes. Read the five bytes as two for the "
            "17-bit register's seed and three for the 25-bit register's seed, lowest byte first.",
            record,
        )
    if not fits_unseen:
        return Result(
            False,
            f"This key fits the known bytes but not the next {UNSEEN_BYTES}",
            "Another key can agree with a short piece of keystream by chance. This one agrees "
            f"with the {KNOWN_BYTES} bytes you were given and then goes its own way, so it is "
            "not the key of this game.",
            record,
        )
    return Result(
        True,
        "Key recovered",
        f"The key {bytes(answer).hex()} reproduces the {KNOWN_BYTES} bytes you were given and "
        f"the next {UNSEEN_BYTES} bytes, which your program never saw. A 40-bit key fell to "
        f"at most {SEED_MAX + 1:,} guesses of its 16-bit part.",
        record,
    )


def _as_the_page_reads(value):
    """Read a value the way the page receives it from Python.

    On the page a tuple arrives as a list, and a float with a whole value (such as 3.0)
    arrives as that whole number, because JavaScript has only one kind of number. So the
    page accepts both wherever it accepts a list or a whole number, and so does this file.
    """
    if isinstance(value, (list, tuple)):
        return [_as_the_page_reads(item) for item in value]
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def _packed(arguments):
    """The page hands one argument through as it is and several as a list; so does this."""
    return _as_the_page_reads(arguments[0] if len(arguments) == 1 else list(arguments))


def _require_no_argument(argument, name):
    if not (argument is None or (isinstance(argument, list) and not argument)):
        raise TypeError(f"Call oracle.{name}() with nothing between the parentheses.")


def _read_bytes(value, where, exact):
    """Strictly read one byte string, as the page's reader does."""
    if isinstance(value, (bytes, bytearray)):
        data = bytes(value)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            if isinstance(item, bool) or not isinstance(item, int) or not 0 <= item <= 255:
                raise TypeError(f"{where}: byte {index} is not a whole number from 0 to 255.")
        data = bytes(value)
    else:
        raise TypeError(
            f"{where} must be a byte array (bytes, or a list of numbers 0 to 255), "
            f"but it is {type(value).__name__}."
        )
    if len(data) != exact:
        raise ValueError(f"Wrong length: {where} must be exactly {exact} bytes, but you sent {len(data)}.")
    return data


def read_seed_range(argument):
    """`small_register(first_seed, count)`: two whole numbers inside the 16-bit seed range."""
    if not isinstance(argument, list) or len(argument) != 2:
        raise TypeError(
            "Call oracle.small_register(first_seed, count) with two whole numbers: the first "
            "seed and how many seeds in a row you want."
        )
    first, count = argument
    if isinstance(first, bool) or isinstance(count, bool) or not isinstance(first, int) or not isinstance(count, int):
        raise TypeError("oracle.small_register(first_seed, count) takes two whole numbers.")
    if not 1 <= count <= MAX_SEEDS_PER_CALL:
        raise ValueError(
            f"oracle.small_register: one call may ask for 1 to {MAX_SEEDS_PER_CALL} seeds, "
            f"but you asked for {count}."
        )
    if first < 0 or first + count - 1 > SEED_MAX:
        raise ValueError(
            f"oracle.small_register: the seeds of the {REGISTER1_BITS}-bit register run from 0 "
            f"to {SEED_MAX}, so first_seed {first} with count {count} reaches past the last seed."
        )
    return first, count


def read_candidates(argument):
    """`survivors(first_seed, second_seeds)`: one run of 17-bit seeds and a 25-bit seed for each."""
    if not isinstance(argument, list) or len(argument) != 2 or not isinstance(argument[1], list):
        raise TypeError(
            "Call oracle.survivors(first_seed, second_seeds) with the first seed of the 17-bit "
            "register and the list of 25-bit seeds you worked out for it."
        )
    first, seconds = argument
    if isinstance(first, bool) or not isinstance(first, int):
        raise TypeError("oracle.survivors(first_seed, second_seeds): the first seed must be a whole number.")
    if not 1 <= len(seconds) <= MAX_CANDIDATES_PER_CALL:
        raise ValueError(
            f"oracle.survivors: one call takes 1 to {MAX_CANDIDATES_PER_CALL} candidate keys, "
            f"but you sent {len(seconds)}."
        )
    if first < 0 or first + len(seconds) - 1 > SEED_MAX:
        raise ValueError(
            f"oracle.survivors: the seeds of the {REGISTER1_BITS}-bit register run from 0 to "
            f"{SEED_MAX}, so first_seed {first} with {len(seconds)} candidates reaches past the last seed."
        )
    for index, value in enumerate(seconds):
        if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= SECOND_SEED_MAX:
            raise ValueError(
                f"oracle.survivors: candidate {index} is not a whole number from 0 to "
                f"{SECOND_SEED_MAX}, the seeds of the {REGISTER2_BITS}-bit register."
            )
    return first, seconds


def read_key(answer):
    """Read the answer: the 40-bit key as exactly five bytes."""
    if isinstance(answer, str):
        raise TypeError(
            f"recover(oracle) must return the key as {KEY_BYTES} bytes, not as text. "
            "Turn hexadecimal text into bytes with bytes.fromhex(text)."
        )
    answer = _as_the_page_reads(answer)
    if not isinstance(answer, bool) and isinstance(answer, (int, float)):
        raise TypeError(
            f"recover(oracle) must return the key as {KEY_BYTES} bytes, not as a number. "
            f'Turn a number into bytes with value.to_bytes({KEY_BYTES}, "little").'
        )
    return _read_bytes(answer, "recover(oracle)", KEY_BYTES)


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise, key=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._key = bytes(key) if key is not None else secrets.token_bytes(KEY_BYTES)
        stream = keystream_bytes(self._key)
        self._known = stream[:KNOWN_BYTES]
        self._unseen = stream[KNOWN_BYTES:]
        self._spent = 0
        self._public = 0
        self._used = 0
        self._calls = 0
        self._over = False

    # One broken rule ends the game, as on the page, even when your program catches the error.
    def _refuse(self, error):
        self._over = True
        raise error

    def _open(self):
        if self._over:
            self._refuse(RuntimeError("This game has ended. Start a fresh game."))

    def _free_call(self):
        self._open()
        self._public += 1
        if self._public > PUBLIC_LIMIT:
            self._refuse(RuntimeError(f"This game allows at most {PUBLIC_LIMIT} calls to its public helper oracles."))

    def _charge(self, name, cost):
        self._spent += cost
        if self._spent > BUDGET:
            self._refuse(RuntimeError(
                f"Over budget: this game allows {BUDGET} queries in total, and this call to "
                f"oracle.{name} with {cost} {'input' if cost == 1 else 'inputs'} brings your total "
                f"to {self._spent}. The game ends as an error, never a win."
            ))
        self._used += cost

    def _count_call(self):
        self._calls += 1
        if self._calls > CALL_LIMIT:
            self._refuse(RuntimeError(CALL_LIMIT_MESSAGE))

    def info(self, *arguments):
        """The public facts of this game: its sizes, its limits and nothing about the key."""
        self._free_call()
        try:
            _require_no_argument(_packed(arguments), "info")
        except TypeError as error:
            self._refuse(error)
        return {
            "key_bytes": KEY_BYTES,
            "known_bytes": KNOWN_BYTES,
            "unseen_bytes_checked": UNSEEN_BYTES,
            "register1_bits": REGISTER1_BITS,
            "register2_bits": REGISTER2_BITS,
            "register1_output_bytes": REGISTER1_OUTPUT_BYTES,
            "seed_max": SEED_MAX,
            "max_seeds_per_call": MAX_SEEDS_PER_CALL,
            "max_candidates_per_call": MAX_CANDIDATES_PER_CALL,
            "second_seed_max": SECOND_SEED_MAX,
            "input_budget": BUDGET,
            "call_limit": CALL_LIMIT,
            "public_calls": PUBLIC_LIMIT,
        }

    def known(self, *arguments):
        """The eight keystream bytes this game gives you. The same bytes every time."""
        self._free_call()
        try:
            _require_no_argument(_packed(arguments), "known")
        except TypeError as error:
            self._refuse(error)
        return self._known

    def small_register(self, *arguments):
        """The first three output bytes of the 17-bit register, for seeds in a row, as numbers."""
        self._open()
        try:
            first, count = read_seed_range(_packed(arguments))
        except (TypeError, ValueError) as error:
            self._refuse(error)
        self._charge("small_register", count)
        self._count_call()
        return [register1_value(seed) for seed in range(first, first + count)]

    def survivors(self, *arguments):
        """The positions of the candidate keys whose keystream reproduces every known byte."""
        self._open()
        try:
            first, seconds = read_candidates(_packed(arguments))
        except (TypeError, ValueError) as error:
            self._refuse(error)
        self._charge("survivors", len(seconds))
        self._count_call()
        places = []
        for index, second in enumerate(seconds):
            key = (first + index).to_bytes(2, "little") + second.to_bytes(3, "little")
            if keystream_bytes(key, KNOWN_BYTES) == self._known:
                places.append(index)
        return places

    def finish(self, answer):
        self._open()
        try:
            key = read_key(answer)
        except (TypeError, ValueError) as error:
            self._refuse(error)
        self._over = True
        result = judge(key, self._known, self._unseen)
        return result._replace(record={**result.record, "oracle_inputs_used": self._used, "oracle_input_budget": BUDGET})


def create_game(exercise):
    return Game(exercise)
