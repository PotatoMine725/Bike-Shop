"""`python -m app.modules.auth.create_admin --username <name>`: creates the first admin.

The password is asked for (or read from stdin when there is no terminal). It is deliberately
not an argument or an environment variable, which would stay in shell history, `ps` or
`docker inspect`."""

import argparse
import asyncio
import getpass
import sys
from collections.abc import Sequence

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.modules.auth.schemas import FirstAdmin
from app.modules.auth.service import AuthService, FirstAdminError


def read_password() -> str:
    if not sys.stdin.isatty():
        # Only the line ending is removed: surrounding spaces may be part of the password.
        return sys.stdin.readline().rstrip("\r\n")
    password = getpass.getpass("Password: ")
    if getpass.getpass("Repeat password: ") != password:
        raise FirstAdminError("The two passwords do not match.")
    return password


async def _create(data: FirstAdmin) -> bool:
    # hide_parameters: a database error must not print the password hash.
    engine = create_async_engine(
        get_settings().database_url, poolclass=NullPool, hide_parameters=True
    )
    try:
        async with AsyncSession(engine, expire_on_commit=False) as session:
            return await AuthService(session).create_first_admin(data)
    finally:
        await engine.dispose()


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.modules.auth.create_admin",
        description="Create the first admin account.",
        allow_abbrev=False,
    )
    parser.add_argument("--username", required=True)
    username = parser.parse_args(argv).username
    try:
        data = FirstAdmin(username=username, password=read_password())
        created = asyncio.run(_create(data))
    except ValidationError as exc:
        # Never print the exception itself: it repeats the rejected input.
        for error in exc.errors(include_input=False):
            field = ".".join(str(part) for part in error["loc"])
            print(f"Invalid {field}: {error['msg']}", file=sys.stderr)
        return 1
    except FirstAdminError as exc:
        print(exc, file=sys.stderr)
        return 1
    if created:
        print(f"Admin '{data.username}' created.")
    else:
        print(f"'{data.username}' is already an admin. Nothing was changed, password included.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
