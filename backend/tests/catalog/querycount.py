from contextlib import contextmanager

from sqlalchemy import event


@contextmanager
def count_queries(engine):
    """Yields a list that collects every SQL statement the engine executes."""
    statements: list[str] = []

    def record(conn, cursor, statement, *args):
        statements.append(statement)

    sync_engine = engine.sync_engine
    event.listen(sync_engine, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(sync_engine, "before_cursor_execute", record)
