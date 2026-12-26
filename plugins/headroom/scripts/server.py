import sys
from collections import OrderedDict
from importlib.metadata import version
from threading import Lock
from uuid import uuid4

from headroom import compress
from mcp.server.mcpserver import MCPServer

server = MCPServer('headroom')
originals = OrderedDict()
lock = Lock()
limit = 8 * 1024 * 1024
total_input = total_output = retained = 0


@server.tool()
def headroom_compress(content: str) -> str:
    """Compress repetitive text. Retrieve originals by id before eviction or restart."""
    global total_input, total_output, retained
    raw = content.encode('utf-8')
    if len(raw) > limit:
        raise ValueError('Split input into chunks of at most 8 MiB.')
    with lock:
        identifier = uuid4().hex
        result = compress([dict(role='tool', tool_call_id=identifier, content=content)], protect_recent=0)
        output = result.messages[0]['content']
        if not output or len(output) >= len(content):
            output = content
        while len(originals) >= 32 or retained + len(raw) > limit:
            retained -= len(originals.popitem(last=False)[1])
        originals[identifier] = raw
        retained += len(raw)
        total_input += len(content)
        total_output += len(output)
        return f'id={identifier} chars={len(content)}->{len(output)}\n{output}'


@server.tool()
def headroom_retrieve(identifier: str, offset: int = 0, length: int = 4096) -> str:
    """Read original text by id, using character offsets and up to 65536 characters per call."""
    if offset < 0 or not 1 <= length <= 65536:
        raise ValueError('Invalid offset or length.')
    with lock:
        if identifier not in originals:
            raise ValueError('Unknown or expired id. Read the original source again.')
        return originals[identifier].decode('utf-8')[offset:offset + length]


@server.tool()
def headroom_stats() -> str:
    """Return process-local character counts and retained original count."""
    with lock:
        return f'input={total_input} output={total_output} originals={len(originals)} bytes={retained}'


if __name__ == '__main__':
    if sys.argv[1:] == ['--version']:
        print('headroom', version('headroom-ai'))
    else:
        server.run(transport='stdio')
