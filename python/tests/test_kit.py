"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import contextlib
import io
import json
import secrets
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "key-recovery.json").read_text(encoding="utf-8"))
FIRST = FIXTURE["keys"][2]
SOLUTION = ROOT / "solutions" / "key_recovery.py"
STARTER = ROOT / "starters" / "key_recovery.py"
# The same one-line change the browser test makes: the attack without its one idea.
CONTROL = SOLUTION.read_text(encoding="utf-8").replace(
    "second_seeds = [(z - x) % 0x1000000 for x in", "second_seeds = [z % 0x1000000 for x in"
)


def stepped(key, count):
    """A second generator, written the long way: clock both registers, add with a carry."""
    first = 0x10000 | int.from_bytes(key[:2], "little")
    second = 0x1000000 | int.from_bytes(key[2:], "little")
    carry = 0
    out = bytearray()
    for _ in range(count):
        x = y = 0
        for index in range(8):
            x |= (first & 1) << index
            y |= (second & 1) << index
            first = (first >> 1) | ((((first >> 14) ^ first) & 1) << 16)
            second = (second >> 1) | ((((second >> 12) ^ (second >> 4) ^ (second >> 3) ^ second) & 1) << 24)
        total = x + y + carry
        out.append(total & 255)
        carry = total >> 8
    return bytes(out)


class ConstructionTests(unittest.TestCase):
    def test_the_fixture_values_are_reproduced(self):
        for record in FIXTURE["keys"]:
            key = bytes.fromhex(record["key_hex"])
            self.assertEqual(oracle.seeds_of(key), (record["register1_seed"], record["register2_seed"]))
            stream = oracle.keystream_bytes(key)
            self.assertEqual(stream.hex(), record["keystream_40_hex"], record["key_hex"])
            self.assertEqual(stream[: oracle.KNOWN_BYTES].hex(), record["known_hex"])
            self.assertEqual(stream[oracle.KNOWN_BYTES:].hex(), record["unseen_hex"])
        for seed, expected in FIXTURE["register1_first3_hex"].items():
            self.assertEqual(oracle.register1_value(int(seed)), int.from_bytes(bytes.fromhex(expected), "little"), seed)
        self.assertEqual(FIXTURE["register1_period"], 2 ** oracle.REGISTER1_BITS - 1)
        self.assertEqual(len(bytes.fromhex(FIRST["unseen_hex"])), oracle.UNSEEN_BYTES)

    def test_the_table_route_and_the_clocked_route_agree(self):
        keys = [bytes.fromhex(record["key_hex"]) for record in FIXTURE["keys"]]
        keys += [secrets.token_bytes(oracle.KEY_BYTES) for _ in range(100)]
        for key in keys:
            self.assertEqual(oracle.keystream_bytes(key), stepped(key, oracle.STREAM_BYTES), key.hex())
        # The single-bit route the tables are built from, used on its own.
        self.assertEqual(
            oracle.register_output(0x10000, oracle.REGISTER1_BITS, oracle.REGISTER1_TAPS, 3)
            .to_bytes(3, "little").hex(),
            FIXTURE["register1_first3_hex"]["0"],
        )

    def test_three_bytes_do_not_determine_the_key_and_eight_do(self):
        twin = FIXTURE["three_byte_twin"]
        a, b = bytes.fromhex(twin["key_a_hex"]), bytes.fromhex(twin["key_b_hex"])
        self.assertEqual(oracle.keystream_bytes(a, 3).hex(), twin["shared_first3_hex"])
        self.assertEqual(oracle.keystream_bytes(b, 3).hex(), twin["shared_first3_hex"])
        self.assertEqual(oracle.keystream_bytes(a, 8).hex(), twin["key_a_known_hex"])
        self.assertEqual(oracle.keystream_bytes(b, 8).hex(), twin["key_b_known_hex"])
        self.assertFalse(oracle.Game("key-recovery", a).finish(b).won)


class GameTests(unittest.TestCase):
    def game(self):
        return oracle.Game("key-recovery", bytes.fromhex(FIRST["key_hex"]))

    def test_info_discloses_constants_only_and_known_stays_the_same(self):
        facts = self.game().info()
        self.assertEqual(set(facts), {
            "key_bytes", "known_bytes", "unseen_bytes_checked", "register1_bits", "register2_bits",
            "register1_output_bytes", "seed_max", "max_seeds_per_call", "max_candidates_per_call",
            "second_seed_max", "input_budget", "call_limit", "public_calls",
        })
        # The numbers of the contract, spelled out so that moving one fails here.
        self.assertEqual(
            [facts[name] for name in (
                "key_bytes", "known_bytes", "unseen_bytes_checked", "register1_bits", "register2_bits",
                "register1_output_bytes", "seed_max", "max_seeds_per_call", "max_candidates_per_call",
                "second_seed_max", "input_budget", "call_limit", "public_calls",
            )],
            [5, 8, 32, 17, 25, 3, 65535, 2048, 2048, 16777215, 262144, 512, 32],
        )
        self.assertEqual(facts["input_budget"], 4 * (facts["seed_max"] + 1))
        self.assertNotIn(FIRST["register1_seed"], facts.values())
        self.assertNotIn(FIRST["register2_seed"], facts.values())
        game = self.game()
        self.assertEqual(game.known().hex(), FIRST["known_hex"])
        self.assertEqual(game.known(), game.known())
        with self.assertRaises(TypeError):
            self.game().info("please")

    def test_every_game_draws_a_new_key(self):
        seen = {oracle.create_game("key-recovery").known() for _ in range(12)}
        self.assertEqual(len(seen), 12)

    def test_each_win_condition_matters_on_its_own(self):
        right = bytes.fromhex(FIRST["key_hex"])
        other = FIXTURE["keys"][3]
        known, unseen = bytes.fromhex(FIRST["known_hex"]), bytes.fromhex(FIRST["unseen_hex"])

        self.assertEqual(oracle.judge(right, known, unseen).title, "Key recovered")
        self.assertTrue(oracle.judge(right, known, unseen).won)
        # Known bytes from one key, checked bytes from another: only one condition can hold.
        mixed = oracle.judge(right, bytes.fromhex(other["known_hex"]), unseen)
        self.assertEqual((mixed.won, mixed.title), (False, "This key does not produce the known bytes"))
        started = oracle.judge(right, known, bytes.fromhex(other["unseen_hex"]))
        self.assertEqual((started.won, started.title), (False, "This key fits the known bytes but not the next 32"))
        self.assertFalse(oracle.judge(bytes.fromhex(other["key_hex"]), known, unseen).won)
        # Swapping the halves of the right key is not the right key.
        self.assertFalse(oracle.judge(right[2:] + right[:2], known, unseen).won)
        self.assertEqual(oracle.evaluate(right, known, unseen)[:2], (True, True))

    def test_wrong_answers_and_wrong_arguments_are_refused(self):
        for wrong in (None, 1234, True, "e51c5b91ab", [1, 2, 3, 4], b"abcd", b"abcdef", [1, 2, 3, 4, 300]):
            with self.assertRaises((TypeError, ValueError), msg=repr(wrong)):
                self.game().finish(wrong)
        self.assertTrue(self.game().finish([int(byte) for byte in bytes.fromhex(FIRST["key_hex"])]).won)
        # The page's own words for a wrong length.
        for wrong, sent in ((b"abcd", 4), ([1, 2, 3, 4, 5, 6], 6)):
            with self.assertRaises(ValueError) as caught:
                self.game().finish(wrong)
            self.assertEqual(str(caught.exception), f"Wrong length: recover(oracle) must be exactly 5 bytes, but you sent {sent}.")
        with self.assertRaises(TypeError):
            self.game().small_register(0)
        with self.assertRaises(TypeError):
            self.game().small_register(0.5, 4)
        with self.assertRaises(ValueError):
            self.game().small_register(0, oracle.MAX_SEEDS_PER_CALL + 1)
        with self.assertRaises(ValueError):
            self.game().small_register(oracle.SEED_MAX - 1, 4)
        with self.assertRaises(ValueError):
            self.game().small_register(-1, 4)
        with self.assertRaises(ValueError):
            self.game().small_register(0, 0)
        with self.assertRaises(ValueError):
            self.game().survivors(-1, [0])
        with self.assertRaises(TypeError):
            self.game().survivors(0, 7)
        with self.assertRaises(TypeError):
            self.game().survivors(0.5, [1])
        with self.assertRaises(ValueError):
            self.game().survivors(0, [])
        with self.assertRaises(ValueError):
            self.game().survivors(0, [0] * (oracle.MAX_CANDIDATES_PER_CALL + 1))
        with self.assertRaises(ValueError):
            self.game().survivors(0, [1, oracle.SECOND_SEED_MAX + 1])
        with self.assertRaises(ValueError):
            self.game().survivors(oracle.SEED_MAX, [0, 0])
        game = self.game()
        self.assertEqual(game.small_register(0, 3)[0], int.from_bytes(bytes.fromhex(FIXTURE["register1_first3_hex"]["0"]), "little"))
        first, second = oracle.seeds_of(bytes.fromhex(FIRST["key_hex"]))
        self.assertEqual(game.survivors(first - 1, [(second + 1) % (oracle.SECOND_SEED_MAX + 1), second, second]), [1])
        self.assertEqual(game.survivors(0, [0, 1, 2]), [])

    def test_a_broken_rule_and_a_finished_game_end_the_game(self):
        game = self.game()
        with self.assertRaises(ValueError):
            game.survivors(0, [])
        with self.assertRaises(RuntimeError):
            game.known()
        done = self.game()
        done.finish(bytes.fromhex(FIRST["key_hex"]))
        with self.assertRaises(RuntimeError):
            done.known()

    def test_the_free_calls_and_the_counted_budget_are_limited(self):
        game = self.game()
        for _ in range(oracle.PUBLIC_LIMIT):
            game.known()
        with self.assertRaises(RuntimeError):
            game.info()

        game = self.game()
        for _ in range(oracle.BUDGET // oracle.MAX_SEEDS_PER_CALL - 1):
            game.small_register(0, oracle.MAX_SEEDS_PER_CALL)
        game.survivors(0, [0] * oracle.MAX_CANDIDATES_PER_CALL)
        self.assertEqual(128 * oracle.MAX_SEEDS_PER_CALL, oracle.BUDGET)
        with self.assertRaises(RuntimeError):
            game.survivors(0, [0])

    def test_the_counted_calls_are_limited_with_the_words_of_the_page(self):
        game = self.game()
        for call in range(oracle.CALL_LIMIT // 2):
            game.small_register(call, 1)
            game.survivors(call, [0])
        with self.assertRaises(RuntimeError) as caught:
            game.survivors(0, [0])
        self.assertEqual(str(caught.exception), (
            "This game allows at most 512 calls to oracle.small_register and oracle.survivors "
            "together. Put up to 2048 seeds or candidate keys into one call."
        ))

    def test_tuples_and_whole_floats_are_read_as_the_page_reads_them(self):
        # On the page a tuple arrives as a list and 3.0 arrives as 3, so both are accepted there.
        key = bytes.fromhex(FIRST["key_hex"])
        self.assertTrue(self.game().finish(tuple(key)).won)
        self.assertTrue(self.game().finish([float(byte) for byte in key]).won)
        game = self.game()
        first, second = oracle.seeds_of(key)
        self.assertEqual(game.small_register(0.0, 3.0), game.small_register((0, 3)))
        self.assertEqual(game.survivors(float(first), (float(second),)), [0])
        self.assertEqual(game.info(()), game.info())
        # A number with a fraction, a true/false value or a number as the answer are refused there too.
        for wrong in ([1.5, 2, 3, 4, 5], [True, 2, 3, 4, 5], 3.0, 2.5):
            with self.assertRaises(TypeError, msg=repr(wrong)):
                self.game().finish(wrong)
        with self.assertRaises(TypeError):
            self.game().small_register(0, 2.5)
        with self.assertRaises(ValueError):
            self.game().survivors(0, [0.5])

    def test_the_record_says_what_happened(self):
        game = self.game()
        game.small_register(0, 10)
        game.survivors(0, [1])
        result = game.finish(bytes.fromhex(FIXTURE["keys"][3]["key_hex"]))
        self.assertEqual(result.record, {
            "exercise": "key-recovery",
            "known_bytes": FIRST["known_hex"],
            "returned_key": FIXTURE["keys"][3]["key_hex"],
            "reproduces_known_bytes": False,
            "reproduces_unseen_bytes": False,
            "unseen_bytes_checked": 32,
            "oracle_inputs_used": 11,
            "oracle_input_budget": oracle.BUDGET,
        })


class OracleViewTests(unittest.TestCase):
    def test_the_program_sees_these_methods_and_nothing_else(self):
        view, errors = run_game.open_oracle(oracle.Game("key-recovery", bytes.fromhex(FIRST["key_hex"])))
        self.assertEqual(
            sorted(name for name in dir(view) if not name.startswith("_")),
            ["info", "known", "small_register", "survivors"],
        )
        self.assertEqual(view.known().hex(), FIRST["known_hex"])
        with self.assertRaises(AttributeError):
            view.finish(bytes(5))
        with self.assertRaises(AttributeError):
            view.key
        self.assertEqual(errors, [])


class ProgramTests(unittest.TestCase):
    def play(self, source, trials=1):
        path = ROOT / "solutions" / "key_recovery.py"
        if source is not None:
            path = ROOT / "tests" / "_control_program.py"
            path.write_text(source, encoding="utf-8")
        try:
            start = run_game.load_program(path)
            with contextlib.redirect_stdout(io.StringIO()):  # a starter may print
                return [run_game.play(start(), "key-recovery") for _ in range(trials)]
        finally:
            if source is not None:
                path.unlink(missing_ok=True)

    def test_the_solution_wins_fresh_games(self):
        for result in self.play(None, trials=2):
            self.assertTrue(result.won, result.detail)
            self.assertEqual(result.title, "Key recovered")
            self.assertLessEqual(result.record["oracle_inputs_used"], 2 * (oracle.SEED_MAX + 1))

    def test_the_starter_and_the_control_do_not_win(self):
        for result in self.play(STARTER.read_text(encoding="utf-8")):
            self.assertFalse(result.won)
            self.assertEqual(result.title, "This key does not produce the known bytes")
        self.assertNotEqual(CONTROL, SOLUTION.read_text(encoding="utf-8"))
        for result in self.play(CONTROL):
            self.assertFalse(result.won)
            self.assertEqual(result.title, "This key does not produce the known bytes")

    def test_the_command_line_plays_and_counts(self):
        for folder, line in (("solutions", "key-recovery: 1/1 wins"), ("starters", "key-recovery: 0/1 wins")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / "key_recovery.py"), "--trials", "1"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
