import cv2
import numpy as np

MAX_PIXELS = 60_000_000


class UnreadablePhoto(Exception):
    pass


# The backend sends small JPEG copies, so anything else is refused.
def read_photo(content: bytes) -> np.ndarray:
    if not content.startswith(b"\xff\xd8\xff"):
        raise UnreadablePhoto
    image = cv2.imdecode(np.frombuffer(content, np.uint8), cv2.IMREAD_COLOR)
    if image is None or image.shape[0] * image.shape[1] > MAX_PIXELS:
        raise UnreadablePhoto
    return cv2.cvtColor(image, cv2.COLOR_BGR2RGB)


def to_input(photo: np.ndarray, size: int, mean, std) -> np.ndarray:
    resized = cv2.resize(photo, (size, size), interpolation=cv2.INTER_AREA)
    scaled = (resized.astype(np.float32) / 255 - mean) / std
    return scaled.transpose(2, 0, 1)[None].astype(np.float32)
