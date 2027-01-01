import cv2
import numpy as np

NAME = "phash-64"
VERSION = "1"


# A perceptual hash: the rough brightness pattern, which hardly changes when a
# photo is resized or compressed again.
def fingerprint(photo: np.ndarray) -> str:
    grey = cv2.cvtColor(photo, cv2.COLOR_RGB2GRAY)
    small = cv2.resize(grey, (32, 32), interpolation=cv2.INTER_AREA)
    pattern = cv2.dct(small.astype(np.float32))[:8, :8].flatten()
    bits = pattern > np.median(pattern[1:])
    return f"{int(''.join('1' if bit else '0' for bit in bits), 2):016x}"
