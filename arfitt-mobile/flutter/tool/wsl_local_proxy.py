"""Forward WSL loopback ports to the Windows ARFitt development servers."""

import argparse
import asyncio
from functools import partial


async def copy_stream(reader, writer):
    while chunk := await reader.read(65536):
        writer.write(chunk)
        await writer.drain()
    writer.write_eof()


async def forward(reader, writer, host, port):
    upstream = None
    try:
        incoming, upstream = await asyncio.open_connection(host, port)
        async with asyncio.TaskGroup() as tasks:
            tasks.create_task(copy_stream(reader, upstream))
            tasks.create_task(copy_stream(incoming, writer))
    except (OSError, ExceptionGroup):
        pass
    finally:
        for stream in (writer, upstream):
            if stream is not None:
                stream.close()


async def main(host):
    async with asyncio.TaskGroup() as tasks:
        for port in (3000, 3001):
            server = await asyncio.start_server(
                partial(forward, host=host, port=port), '127.0.0.1', port
            )
            print(f'WSL localhost:{port} → Windows {host}:{port}', flush=True)
            tasks.create_task(server.serve_forever())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('host', help='Windows host IP as seen from WSL')
    try:
        asyncio.run(main(parser.parse_args().host))
    except KeyboardInterrupt:
        pass
