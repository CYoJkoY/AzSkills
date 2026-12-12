"""Errors shared by the CLI, API client, and MCP tools."""


class CliError(Exception):
    """A user-facing failure that should exit non-zero without a traceback."""


class ApiError(Exception):
    """An error code returned by the MediaWiki API."""

    def __init__(self, code: str, info: str) -> None:
        super().__init__(f"{code}: {info}")
        self.code = code
        self.info = info
