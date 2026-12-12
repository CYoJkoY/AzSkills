#!/usr/bin/env python3
"""Command-line entry point for the site-specific Brotato Wiki client."""

import sys

from wiki_lib.cli import main


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
