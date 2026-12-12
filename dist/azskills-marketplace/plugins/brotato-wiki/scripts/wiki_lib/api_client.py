"""Minimal MediaWiki API client specialized for the Brotato Wiki."""

from __future__ import annotations

import http.client
import http.cookiejar
import json
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request

from .errors import ApiError, CliError
from .session_store import load_session
from .settings import read_settings

API_URL = "https://brotato.wiki.spellsandguns.com/api.php"
USER_AGENT = "AzSkills-brotato-wiki/2.0 (https://github.com/CYoJkoY/AzSkills)"


class Api:
    """MediaWiki API requests with persistent cookies and bounded retries."""

    def __init__(self, url: str = API_URL, *, timeout: int | None = None, retries: int | None = None) -> None:
        settings = read_settings()
        self.url = url
        self.timeout = timeout if timeout is not None else settings["request_timeout"]
        self.retries = retries if retries is not None else settings["read_attempts"]
        self.cookies = http.cookiejar.CookieJar()
        self.has_saved_session = load_session(self.cookies)
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookies)
        )
        self.token: str | None = None

    def request(self, params: dict[str, object], *, post: bool = False) -> dict:
        payload = {"format": "json", "formatversion": "2", **params}
        encoded = urllib.parse.urlencode(payload, doseq=True).encode("utf-8")
        if post:
            url, data = self.url, encoded
        else:
            url, data = f"{self.url}?{encoded.decode('ascii')}", None
        attempts = 1 if params.get("action") in {"edit", "login", "upload"} else self.retries
        for attempt in range(1, attempts + 1):
            try:
                return self._send(url, data)
            except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
                retryable = not isinstance(error, urllib.error.HTTPError) or error.code in {429, 502, 503, 504}
                if attempt == attempts or not retryable:
                    hint = "; re-read the page before retrying" if params.get("action") == "edit" else ""
                    reason = getattr(error, "reason", str(error))
                    raise CliError(f"cannot reach {self.url}: {reason}{hint}") from error
                time.sleep(attempt)
        raise AssertionError("unreachable")

    def request_multipart(self, params: dict[str, object], files: dict[str, tuple[str, bytes, str]]) -> dict:
        """POST fields plus file parts. Uploads are never retried automatically."""
        boundary = "----AzSkills" + secrets.token_hex(16)
        chunks: list[bytes] = []
        payload = {"format": "json", "formatversion": "2", **params}
        for name, value in payload.items():
            chunks.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode("utf-8")
            )
        for name, (filename, content, content_type) in files.items():
            chunks.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\n"
                f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
            )
            chunks.append(content)
            chunks.append(b"\r\n")
        chunks.append(f"--{boundary}--\r\n".encode("utf-8"))
        body = b"".join(chunks)
        req = urllib.request.Request(
            self.url, data=body,
            headers={"User-Agent": USER_AGENT,
                     "Content-Type": f"multipart/form-data; boundary={boundary}",
                     "Content-Length": str(len(body))},
        )
        try:
            with self.opener.open(req, timeout=self.timeout) as response:
                raw = response.read().decode("utf-8")
        except (urllib.error.URLError, OSError, http.client.HTTPException) as error:
            reason = getattr(error, "reason", str(error))
            raise CliError(
                f"cannot reach {self.url}: {reason}; re-check the file page before retrying"
            ) from error
        try:
            result = json.loads(raw)
        except json.JSONDecodeError as error:
            raise CliError(f"the wiki API returned invalid JSON: {error}") from error
        if "error" in result:
            raise ApiError(result["error"].get("code", "error"), result["error"].get("info", ""))
        return result

    def _send(self, url: str, data: bytes | None) -> dict:
        req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
        with self.opener.open(req, timeout=self.timeout) as response:
            raw = response.read().decode("utf-8")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError as error:
            raise CliError(f"the wiki API returned invalid JSON: {error}") from error
        if "error" in body:
            raise ApiError(body["error"].get("code", "error"), body["error"].get("info", ""))
        return body

    def query(self, **params: object) -> dict:
        return self.request({"action": "query", **params}).get("query", {})

    def siteinfo(self) -> dict:
        return self.query(meta="siteinfo", siprop="general")["general"]

    def login(self, user: str, password: str) -> None:
        token = self.request(
            {"action": "query", "meta": "tokens", "type": "login"}, post=True
        )["query"]["tokens"]["logintoken"]
        result = self.request(
            {"action": "login", "lgname": user, "lgpassword": password, "lgtoken": token},
            post=True,
        ).get("login", {})
        if result.get("result") != "Success":
            reason = f"{result.get('result', 'unknown')} {result.get('reason', '')}".strip()
            raise CliError(f"login failed: {reason}")
        self.token = None

    def whoami(self) -> dict:
        return self.query(meta="userinfo", uiprop="rights|groups|blockinfo")["userinfo"]

    def csrf(self) -> str:
        if self.token is None:
            self.token = self.request(
                {"action": "query", "meta": "tokens", "type": "csrf"}, post=True
            )["query"]["tokens"]["csrftoken"]
        return self.token

    def page(self, title: str) -> dict:
        data = self.query(
            titles=title,
            prop="revisions",
            rvprop="ids|timestamp|content",
            rvslots="main",
        )
        page = data["pages"][0]
        if page.get("invalid"):
            raise CliError(f"Invalid page title: {title}")
        return page

    def entries(self, params: dict[str, object], *, key: str, page_property: bool = False, limit: int | None = None) -> list[dict]:
        items: list[dict] = []
        continuation: dict[str, object] = {}
        while True:
            result = self.request({"action": "query", **params, **continuation})
            data = result["query"]
            if page_property:
                page = data["pages"][0]
                if page.get("invalid") or page.get("missing"):
                    raise CliError(f"Page does not exist or has an invalid title: {params['titles']}")
                data = page
            items.extend(data.get(key, []))
            continuation = result.get("continue", {})
            if not continuation or (limit is not None and len(items) >= limit):
                return items if limit is None else items[:limit]


def existing_page(api: Api, title: str) -> dict:
    page = api.page(title)
    if page.get("missing"):
        raise CliError(f"Page does not exist: {title}")
    return page


def revision_of(page: dict) -> tuple[int, str]:
    if not page.get("revisions"):
        raise CliError(f"Revision unavailable: {page['title']}")
    revision = page["revisions"][0]
    return revision["revid"], revision["timestamp"]


def page_text(page: dict) -> str:
    revision_of(page)
    slot = page["revisions"][0].get("slots", {}).get("main", {})
    if "content" not in slot:
        raise CliError(f"Page content unavailable: {page['title']}")
    return slot["content"]
