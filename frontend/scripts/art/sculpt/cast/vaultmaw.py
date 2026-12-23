"""Vaultmaw: an iron vault with six legs and an appetite."""
from _vault import FINE, MATTER, grain, vault  # noqa: F401


def make():
    return vault(3)
