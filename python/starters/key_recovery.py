"""Starter: look at what the game gives you, then find the 40-bit key.

The game draws a new key, runs this lab's generator and shows you the first eight
keystream bytes. Return the key that made them. This program returns five zero bytes,
which is almost certainly the wrong key, so it wins about once in a trillion games.
"""

KEY_BYTES = 5


def recover(oracle) -> bytes:
    facts = oracle.info()
    known = oracle.known()
    print("known keystream bytes:", known.hex())
    print("the answer is", facts["key_bytes"], "bytes, and", facts["unseen_bytes_checked"],
          "more bytes are checked against it")

    # You may clock the 17-bit register on its own, up to 2,048 seeds in one call. For each
    # seed you get the first three output bytes of that register, read as one number.
    print("seeds 0 and 1 put out", oracle.small_register(0, 2))

    # You may also ask which candidate keys reproduce all eight known bytes. A candidate is
    # a seed for the 17-bit register (counted up from the first one you name) together with
    # a seed for the 25-bit register. You get back the positions in your list that fit.
    print("do the keys (0, 0) and (1, 0) fit?", oracle.survivors(0, [0, 0]))

    # Ask in large batches: one game allows 512 calls to these two helpers together.

    # TODO: find the key whose keystream starts with the bytes in `known`.
    # Return it as five bytes: two bytes for the 17-bit register's seed, then three bytes
    # for the 25-bit register's seed, each lowest byte first.
    return bytes(KEY_BYTES)
