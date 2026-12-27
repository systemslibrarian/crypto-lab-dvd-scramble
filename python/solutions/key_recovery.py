"""Guess the small register, let the keystream give you the large one.

Stevenson's report on CSS (8 November 1999, section 2) describes this attack: guess the
start of the smaller register, clock it, and the known output then determines the other
register. Here the two registers are added byte by byte with a carry, so the first three
bytes are one addition modulo 2**24: Z = X + Y, where Y is exactly the 25-bit register's
seed. Each of the 65,536 guesses therefore gives one whole candidate key, and the eight
known bytes leave only the right one (a wrong one also fits in about one game in 17 million).
"""

KEY_BYTES = 5


def recover(oracle) -> bytes:
    facts = oracle.info()
    known = oracle.known()

    # The first three keystream bytes, read lowest byte first, are X + Y modulo 2**24.
    z = int.from_bytes(known[:3], "little")

    seeds = facts["max_seeds_per_call"]
    for first in range(0, facts["seed_max"] + 1, seeds):
        # X for each of 2,048 guesses, then take X away: what is left is the other seed.
        second_seeds = [(z - x) % 0x1000000 for x in oracle.small_register(first, seeds)]

        # Every candidate fits the first three known bytes by construction. Almost always
        # only the right key fits all eight, so one position in one block comes back.
        for place in oracle.survivors(first, second_seeds):
            s1, s2 = first + place, second_seeds[place]
            return s1.to_bytes(2, "little") + s2.to_bytes(3, "little")

    return bytes(KEY_BYTES)
