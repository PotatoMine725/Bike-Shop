"""A broker that accepts connections and never answers, unlike a closed port, which refuses at
once and so hides a missing timeout."""

import contextlib
import socket
import threading
from collections.abc import Iterator


@contextlib.contextmanager
def silent_broker() -> Iterator[str]:
    """Yields the redis URL of a local socket that accepts and then stays silent."""
    server = socket.create_server(("127.0.0.1", 0))
    held: list[socket.socket] = []

    def accept() -> None:
        with contextlib.suppress(OSError):  # the server was closed
            while True:
                held.append(server.accept()[0])

    threading.Thread(target=accept, daemon=True).start()
    try:
        yield f"redis://127.0.0.1:{server.getsockname()[1]}/0"
    finally:
        server.close()
        for connection in held:
            connection.close()
