import torch

DTYPE = torch.float32


def get_device() -> torch.device:
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def release(device) -> None:
    """Hand back the video memory PyTorch is holding on to for reuse.

    PyTorch keeps every block it has ever used, so that the next render or training step need not
    ask the card again. Left alone, the program's share of the card only ever grows to the largest
    thing it has done, and other programs cannot have it. Nothing in use is touched.
    """
    if torch.device(device).type == "cuda":
        torch.cuda.empty_cache()
