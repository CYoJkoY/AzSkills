import json
import re
import sys
from hashlib import sha256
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
def headroom_compress(content: str, preview_chars: int = 4096) -> str:
    """Compress raw repetitive text only, never RTK summaries or Context Mode excerpts."""
    global total_input, total_output, retained
    if not 256 <= preview_chars <= 65536:
        raise ValueError('preview_chars must be between 256 and 65536.')
    if re.match(r'^id=[0-9a-f]{32} chars=\d+->\d+(?: [^\r\n]*)?\r?\n', content):
        raise ValueError('Already compressed. Use headroom_retrieve with the original id.')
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
        preview = output[:preview_chars]
        response = f'id={identifier} chars={len(content)}->{len(preview)} sha256={sha256(raw).hexdigest()} original_chars={len(content)} preview_only=true\n{preview}'
        total_output += len(response)
        return response


@server.tool()
def headroom_retrieve(identifier: str, offset: int = 0, length: int = 4096, for_index: bool = False) -> str:
    """Read up to 65536 original characters. for_index returns JSON arguments for ctx_index, without writing to an index."""
    if offset < 0 or not 1 <= length <= 65536:
        raise ValueError('Invalid offset or length.')
    with lock:
        if identifier not in originals:
            raise ValueError('Unknown or expired id. Read the original source again.')
        content = originals[identifier].decode('utf-8')[offset:offset + length]
        if for_index:
            if not content:
                raise ValueError('No original text at this offset.')
            source = f'headroom-{identifier}-{offset}-{offset + len(content)}'
            return json.dumps(dict(source=source, content=content), ensure_ascii=False)
        return content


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
