"""Errors shared by the read-only CLI and the API client."""


class CliError(Exception):
    """A user-facing failure that should exit non-zero without a traceback."""


class ApiError(Exception):
    """An error code returned by the MediaWiki API."""

    def __init__(self, code: str, info: str) -> None:
        super().__init__(f"{code}: {info}")
        self.code = code
        self.info = info
