import torch

DTYPE = torch.float32


def get_device() -> torch.device:
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")
