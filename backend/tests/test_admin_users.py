import asyncio
import uuid
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update

from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal, engine
from app.main import app
from app.modules.auth.models import ADMIN_ROLE, CUSTOMER_ROLE, Role, User, UserRole
from app.modules.chatbot.deps import get_principal


@pytest.fixture(autouse=True)
async def _dispose_engine():
    yield
    await engine.dispose()


async def _ensure_roles(session) -> None:
    for role_name in (ADMIN_ROLE, CUSTOMER_ROLE):
        if await session.get(Role, role_name) is None:
            session.add(Role(name=role_name, description=role_name))
    await session.flush()


async def _create_user(
    session,
    *,
    username: str,
    email: str | None = None,
    first_name: str | None = None,
    last_name: str | None = None,
    password: str = "Secret123!",
    roles: tuple[str, ...] = (CUSTOMER_ROLE,),
    is_active: bool = True,
    google_sub: str | None = None,
    facebook_id: str | None = None,
) -> User:
    await _ensure_roles(session)
    user = User(
        id=str(uuid.uuid4()),
        username=username,
        email=email,
        first_name=first_name,
        last_name=last_name,
        password=hash_password(password),
        is_active=is_active,
        google_sub=google_sub,
        facebook_id=facebook_id,
    )
    session.add(user)
    await session.flush()
    for role_name in roles:
        session.add(UserRole(user_id=user.id, role_name=role_name))
    await session.commit()
    return user


@pytest.mark.asyncio
async def test_admin_users_requires_admin_role() -> None:
    async with SessionLocal() as session:
        customer = await _create_user(
            session,
            username=f"cust_{uuid.uuid4().hex[:8]}",
            roles=(CUSTOMER_ROLE,),
        )
    customer_token = create_access_token(customer.id, customer.username)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        assert (await client.get("/api/admin/users")).status_code == 401
        assert (
            await client.patch(f"/api/admin/users/{customer.id}", json={"is_active": False})
        ).status_code == 401

        headers = {"Authorization": f"Bearer {customer_token}"}
        assert (await client.get("/api/admin/users", headers=headers)).status_code == 403
        assert (
            await client.patch(
                f"/api/admin/users/{customer.id}",
                json={"is_active": False},
                headers=headers,
            )
        ).status_code == 403


@pytest.mark.asyncio
async def test_list_users_filters_pagination_and_hides_sensitive_fields() -> None:
    tag = uuid.uuid4().hex[:8]
    async with SessionLocal() as session:
        admin = await _create_user(
            session,
            username=f"adm_{tag}",
            email=f"adm_{tag}@example.com",
            first_name="Admin",
            last_name="One",
            roles=(ADMIN_ROLE, CUSTOMER_ROLE),
        )
        active_cust = await _create_user(
            session,
            username=f"an_{tag}",
            email=f"an_{tag}@example.com",
            first_name="An",
            last_name="Nguyen",
            roles=(CUSTOMER_ROLE,),
            is_active=True,
            google_sub=f"gsub_{tag}",
            facebook_id=f"fb_{tag}",
        )
        locked_cust = await _create_user(
            session,
            username=f"binh_{tag}",
            email=f"binh_{tag}@example.com",
            first_name="Binh",
            last_name="Tran",
            roles=(CUSTOMER_ROLE,),
            is_active=False,
        )

    token = create_access_token(admin.id, admin.username)
    headers = {"Authorization": f"Bearer {token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get(f"/api/admin/users?q={tag}&page=1&size=2", headers=headers)
        assert res.status_code == 200
        body = res.json()
        assert body["total"] == 3
        assert body["page"] == 1
        assert body["size"] == 2
        assert len(body["items"]) == 2
        for item in body["items"]:
            assert "password" not in item
            assert "google_sub" not in item
            assert "facebook_id" not in item

        res_role = await client.get(f"/api/admin/users?q={tag}&role=admin", headers=headers)
        assert [u["id"] for u in res_role.json()["items"]] == [admin.id]

        res_inactive = await client.get(
            f"/api/admin/users?q={tag}&status=inactive", headers=headers
        )
        assert [u["id"] for u in res_inactive.json()["items"]] == [locked_cust.id]

        res_name = await client.get("/api/admin/users?q=An Nguyen", headers=headers)
        assert any(u["id"] == active_cust.id for u in res_name.json()["items"])

        res_display_name = await client.get("/api/admin/users?q=Nguyen An", headers=headers)
        assert any(u["id"] == active_cust.id for u in res_display_name.json()["items"])

        res_wildcard = await client.get("/api/admin/users?q=%", headers=headers)
        assert res_wildcard.json()["total"] == 0

        res_page_limit = await client.get("/api/admin/users?page=10001", headers=headers)
        assert res_page_limit.status_code == 422


@pytest.mark.asyncio
async def test_locked_user_blocked_everywhere(monkeypatch: pytest.MonkeyPatch) -> None:
    tag = uuid.uuid4().hex[:8]
    async with SessionLocal() as session:
        admin = await _create_user(
            session,
            username=f"adm_lock_{tag}",
            roles=(ADMIN_ROLE,),
        )
        target = await _create_user(
            session,
            username=f"target_{tag}",
            email=f"target_{tag}@example.com",
            password="Password123!",
            roles=(ADMIN_ROLE, CUSTOMER_ROLE),
            google_sub=f"gsub_lock_{tag}",
            facebook_id=f"fb_lock_{tag}",
        )

    admin_token = create_access_token(admin.id, admin.username)
    target_token = create_access_token(target.id, target.username)

    monkeypatch.setattr(
        "app.modules.auth.service.verify_google_id_token",
        lambda *_args, **_kwargs: SimpleNamespace(
            subject=f"gsub_lock_{tag}",
            email=f"target_{tag}@example.com",
            first_name="Target",
            last_name="User",
        ),
    )

    async def fake_fb(*_args, **_kwargs):
        return SimpleNamespace(
            subject=f"fb_lock_{tag}",
            email=f"target_{tag}@example.com",
            first_name="Target",
            last_name="User",
        )

    monkeypatch.setattr("app.modules.auth.service.verify_facebook_access_token", fake_fb)
    app.state.session_factory = SessionLocal

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        lock_res = await client.patch(
            f"/api/admin/users/{target.id}",
            json={"is_active": False},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert lock_res.status_code == 200
        assert lock_res.json()["is_active"] is False

        # Password login -> 403 account_locked
        pw_res = await client.post(
            "/api/auth/login",
            json={"username": target.username, "password": "Password123!"},
        )
        assert pw_res.status_code == 403
        assert pw_res.json()["code"] == "account_locked"

        # Google login -> 403 account_locked
        g_res = await client.post("/api/auth/google", json={"id_token": "fake"})
        assert g_res.status_code == 403
        assert g_res.json()["code"] == "account_locked"

        # Facebook login -> 403 account_locked
        fb_res = await client.post("/api/auth/facebook", json={"access_token": "fake"})
        assert fb_res.status_code == 403
        assert fb_res.json()["code"] == "account_locked"

        # Old token on get_current_user (/api/auth/me) -> 401
        me_res = await client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {target_token}"},
        )
        assert me_res.status_code == 401

        # Old token on require_role (/api/admin/users) -> 401
        adm_res = await client.get(
            "/api/admin/users",
            headers={"Authorization": f"Bearer {target_token}"},
        )
        assert adm_res.status_code == 401

        # Old token on chatbot/deps.py get_principal -> user_id is None
        fake_request = SimpleNamespace(
            headers={"authorization": f"Bearer {target_token}"},
            client=SimpleNamespace(host="127.0.0.1"),
            app=app,
        )
        principal = await get_principal(fake_request)
        assert principal.user_id is None


@pytest.mark.asyncio
async def test_role_change_preserves_other_roles_and_enforces_constraints() -> None:
    tag = uuid.uuid4().hex[:8]
    async with SessionLocal() as session:
        admin1 = await _create_user(session, username=f"adm1_{tag}", roles=(ADMIN_ROLE,))
        admin2 = await _create_user(
            session, username=f"adm2_{tag}", roles=(ADMIN_ROLE, CUSTOMER_ROLE)
        )
        cust = await _create_user(session, username=f"cust_{tag}", roles=(CUSTOMER_ROLE,))

    token1 = create_access_token(admin1.id, admin1.username)
    headers1 = {"Authorization": f"Bearer {token1}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 404 user_not_found
        r404 = await client.patch(
            f"/api/admin/users/{uuid.uuid4()}",
            json={"is_active": False},
            headers=headers1,
        )
        assert r404.status_code == 404
        assert r404.json()["code"] == "user_not_found"

        # 409 cannot_modify_self (lock & demote)
        r_self_lock = await client.patch(
            f"/api/admin/users/{admin1.id}",
            json={"is_active": False},
            headers=headers1,
        )
        assert r_self_lock.status_code == 409
        assert r_self_lock.json()["code"] == "cannot_modify_self"

        r_self_demote = await client.patch(
            f"/api/admin/users/{admin1.id}",
            json={"role": "customer"},
            headers=headers1,
        )
        assert r_self_demote.status_code == 409
        assert r_self_demote.json()["code"] == "cannot_modify_self"

        # Promote customer -> admin, then demote -> customer (preserves customer role)
        r_promote = await client.patch(
            f"/api/admin/users/{cust.id}",
            json={"role": "admin"},
            headers=headers1,
        )
        assert r_promote.status_code == 200
        assert r_promote.json()["role"] == "admin"

        r_demote = await client.patch(
            f"/api/admin/users/{cust.id}",
            json={"role": "customer"},
            headers=headers1,
        )
        assert r_demote.status_code == 200
        assert r_demote.json()["role"] == "customer"

    async with SessionLocal() as session:
        roles = list(
            await session.scalars(select(UserRole.role_name).where(UserRole.user_id == cust.id))
        )
        assert roles == [CUSTOMER_ROLE]

    # Concurrent demote of the last two admins: isolate so only admin1 & admin2 are active admins
    async with SessionLocal() as session:
        other_active_admin_ids = list(
            await session.scalars(
                select(User.id)
                .join(UserRole, UserRole.user_id == User.id)
                .where(
                    UserRole.role_name == ADMIN_ROLE,
                    User.is_active.is_(True),
                    User.id.notin_([admin1.id, admin2.id]),
                )
            )
        )
        if other_active_admin_ids:
            await session.execute(
                update(User).where(User.id.in_(other_active_admin_ids)).values(is_active=False)
            )
            await session.commit()

    token2 = create_access_token(admin2.id, admin2.username)
    headers2 = {"Authorization": f"Bearer {token2}"}
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res_a, res_b = await asyncio.gather(
                client.patch(
                    f"/api/admin/users/{admin2.id}", json={"role": "customer"}, headers=headers1
                ),
                client.patch(
                    f"/api/admin/users/{admin1.id}", json={"role": "customer"}, headers=headers2
                ),
            )
            statuses = sorted([res_a.status_code, res_b.status_code])
            assert statuses in ([200, 409], [200, 403])
            failed = res_a if res_a.status_code != 200 else res_b
            assert failed.json()["code"] in ("last_admin", "forbidden")

        async with SessionLocal() as session:
            remaining_admins = list(
                await session.scalars(
                    select(UserRole.user_id).where(
                        UserRole.role_name == ADMIN_ROLE,
                        UserRole.user_id.in_([admin1.id, admin2.id]),
                    )
                )
            )
            assert len(remaining_admins) == 1
    finally:
        if other_active_admin_ids:
            async with SessionLocal() as session:
                await session.execute(
                    update(User).where(User.id.in_(other_active_admin_ids)).values(is_active=True)
                )
                await session.commit()
