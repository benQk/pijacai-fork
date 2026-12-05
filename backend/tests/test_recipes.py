# — verzije receptur: branje, ustvarjanje, urejanje in aktivacija.
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Date, cast, func, select
from sqlalchemy.exc import IntegrityError

from app.core.security import JWT_SECRET, create_access_token
from app.database import get_db
from app.main import app
from app.models import (
    Material,
    MaterialType,
    OrderStatus,
    Product,
    ProductionOrder,
    Recipe,
    RecipeItem,
    Role,
    User,
)


def setup_data(db):
    suffix = uuid4().hex
    quality = User(name="Test kakovost", email=f"recipes-quality-{suffix}@pijacai.local",
                   password_hash="unused", role=Role.quality)
    planner = User(name="Test planer", email=f"recipes-planner-{suffix}@pijacai.local",
                   password_hash="unused", role=Role.planner)
    materials = [
        Material(name=f"Test koncentrat {suffix}", type=MaterialType.ingredient, unit="kg"),
        Material(name=f"Test sladkor {suffix}", type=MaterialType.ingredient, unit="kg"),
        Material(name=f"Test plastenka {suffix}", type=MaterialType.packaging, unit="kos"),
    ]
    extra_material = Material(name=f"Test barvilo {suffix}", type=MaterialType.ingredient, unit="kg")
    product = Product(name=f"Test sok {suffix}", sku=f"REC-{suffix}", unit="kos")
    no_recipe = Product(name=f"Brez recepture {suffix}", sku=f"NEW-{suffix}", unit="kos")
    inactive_only = Product(name=f"Brez aktivne {suffix}", sku=f"OLD-{suffix}", unit="kos")
    used_product = Product(name=f"Uporabljena {suffix}", sku=f"USED-{suffix}", unit="kos")
    draft_product = Product(name=f"Osnutek {suffix}", sku=f"DRAFT-{suffix}", unit="kos")
    db.add_all([quality, planner, *materials, extra_material, product, no_recipe, inactive_only,
                used_product, draft_product])
    db.flush()

    recipe = Recipe(product_id=product.id, version=1, output_qty=Decimal("1000"), active=True)
    inactive_recipe = Recipe(product_id=inactive_only.id, version=1, output_qty=Decimal("1000"), active=False)
    used_recipe = Recipe(product_id=used_product.id, version=1, output_qty=Decimal("1000"), active=False)
    draft_base = Recipe(product_id=draft_product.id, version=1, output_qty=Decimal("1000"), active=True)
    draft_recipe = Recipe(product_id=draft_product.id, version=2, output_qty=Decimal("1000"), active=False)
    db.add_all([recipe, inactive_recipe, used_recipe, draft_base, draft_recipe])
    db.flush()
    db.add_all([
        RecipeItem(recipe_id=recipe.id, material_id=materials[0].id, qty=Decimal("80")),
        RecipeItem(recipe_id=recipe.id, material_id=materials[1].id, qty=Decimal("25")),
        RecipeItem(recipe_id=recipe.id, material_id=materials[2].id, qty=Decimal("1000")),
        RecipeItem(recipe_id=used_recipe.id, material_id=materials[0].id, qty=Decimal("10")),
        RecipeItem(recipe_id=draft_base.id, material_id=materials[0].id, qty=Decimal("80")),
        RecipeItem(recipe_id=draft_recipe.id, material_id=materials[0].id, qty=Decimal("50")),
        RecipeItem(recipe_id=draft_recipe.id, material_id=materials[1].id, qty=Decimal("5")),
    ])
    today = db.scalar(select(cast(func.timezone("Europe/Ljubljana", func.now()), Date)))
    db.add_all([
        ProductionOrder(product_id=product.id, recipe_id=recipe.id, planned_qty=100,
                        planned_date=today, status=OrderStatus.planned, created_by=planner.id),
        ProductionOrder(product_id=used_product.id, recipe_id=used_recipe.id, planned_qty=100,
                        planned_date=today, status=OrderStatus.planned, created_by=planner.id),
    ])
    db.commit()
    return SimpleNamespace(
        quality=quality,
        planner=planner,
        product=product,
        recipe=recipe,
        no_recipe=no_recipe,
        inactive_only=inactive_only,
        inactive_recipe=inactive_recipe,
        used_product=used_product,
        used_recipe=used_recipe,
        draft_product=draft_product,
        draft_recipe=draft_recipe,
        materials=materials,
        extra_material=extra_material,
        today=today,
    )


@pytest.fixture
def recipe_client(inventory_db):
    data = setup_data(inventory_db)

    def override_db():
        yield inventory_db

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client:
            yield client, inventory_db, data
    finally:
        app.dependency_overrides.clear()


def auth(user):
    return {"Authorization": f"Bearer {create_access_token(user)}"}


def create_version(client, data, product=None):
    response = client.post(
        f"/api/products/{(product or data.product).id}/recipe-versions",
        headers=auth(data.quality),
    )
    assert response.status_code == 201
    return response.json()


def save_body(data, **changes):
    return {
        "output_qty": "1000.000",
        "items": [{"material_id": data.materials[0].id, "qty": "80.000"}],
        **changes,
    }


def recipe_count(db, product):
    return db.scalar(select(func.count()).select_from(Recipe).where(Recipe.product_id == product.id))


def item_state(db, recipe_id):
    rows = db.scalars(select(RecipeItem).where(RecipeItem.recipe_id == recipe_id)
                      .order_by(RecipeItem.material_id)).all()
    return [(row.material_id, row.qty) for row in rows]


def test_material_lookup_returns_all_materials_with_type_and_unit(recipe_client):
    client, _, data = recipe_client
    response = client.get("/api/traceability/materials", headers=auth(data.quality))
    assert response.status_code == 200
    result = response.json()
    ids = {item["id"] for item in result}
    assert {material.id for material in [*data.materials, data.extra_material]} <= ids
    item = next(item for item in result if item["id"] == data.materials[0].id)
    assert set(item) == {"id", "name", "type", "unit"}
    assert item["unit"] == "kg"
    assert item["type"] == "ingredient"


def test_product_lookup_includes_products_without_recipes(recipe_client):
    client, _, data = recipe_client
    response = client.get("/api/lookup/recipe-products", headers=auth(data.quality))
    assert response.status_code == 200
    ids = {item["id"] for item in response.json()}
    assert data.no_recipe.id in ids
    assert data.product.id in ids


def test_list_versions_returns_created_at_status_and_flags(recipe_client):
    client, _, data = recipe_client
    response = client.get(f"/api/products/{data.product.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 200
    [version] = response.json()
    assert version["version"] == 1
    assert version["active"] is True
    assert version["created_at"]
    assert version["used_in_orders"] is True
    assert version["editable"] is False
    assert version["activatable"] is False


def test_list_versions_is_ordered_descending_and_marks_new_draft(recipe_client):
    client, _, data = recipe_client
    created = create_version(client, data)
    response = client.get(f"/api/products/{data.product.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 200
    versions = response.json()
    assert [version["version"] for version in versions] == [2, 1]
    draft = versions[0]
    assert draft["id"] == created["id"]
    assert draft["editable"] is True
    assert draft["activatable"] is True


def test_list_versions_for_unknown_product_is_404(recipe_client):
    client, db, data = recipe_client
    missing = db.scalar(select(func.max(Product.id))) + 1
    response = client.get(f"/api/products/{missing}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 404
    assert response.json() == {"detail": "Izdelek ni najden."}


def test_version_detail_returns_product_and_items(recipe_client):
    client, _, data = recipe_client
    response = client.get(f"/api/recipe-versions/{data.recipe.id}", headers=auth(data.quality))
    assert response.status_code == 200
    result = response.json()
    assert result["product_id"] == data.product.id
    assert result["product_name"] == data.product.name
    assert result["product_unit"] == data.product.unit
    assert result["version"] == 1
    assert result["used_in_orders"] is True
    assert len(result["items"]) == 3
    first = result["items"][0]
    assert set(first) == {"material_id", "material_name", "material_type", "unit", "qty"}
    assert first["material_id"] == data.materials[0].id
    assert Decimal(first["qty"]) == Decimal("80")


def test_version_detail_for_unknown_recipe_is_404(recipe_client):
    client, db, data = recipe_client
    missing = db.scalar(select(func.max(Recipe.id))) + 1
    response = client.get(f"/api/recipe-versions/{missing}", headers=auth(data.quality))
    assert response.status_code == 404
    assert response.json() == {"detail": "Receptura ni najdena."}


def test_create_version_copies_active_content_as_inactive(recipe_client):
    client, db, data = recipe_client
    before_items = item_state(db, data.recipe.id)
    response = client.post(f"/api/products/{data.product.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 201
    result = response.json()
    assert result["version"] == 2
    assert result["active"] is False
    assert result["used_in_orders"] is False
    assert result["editable"] is True
    assert result["activatable"] is True
    assert result["created_at"]
    assert Decimal(result["output_qty"]) == Decimal("1000")
    assert item_state(db, result["id"]) == before_items
    assert db.get(Recipe, result["id"]).active is False


def test_create_first_version_for_product_without_recipe(recipe_client):
    client, db, data = recipe_client
    response = client.post(f"/api/products/{data.no_recipe.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 201
    result = response.json()
    assert result["version"] == 1
    assert result["active"] is False
    assert result["items"] == []
    assert result["editable"] is True
    assert result["activatable"] is False
    assert Decimal(result["output_qty"]) == Decimal("1.000")


def test_create_version_rejects_versions_without_active_recipe(recipe_client):
    client, db, data = recipe_client
    before = recipe_count(db, data.inactive_only)
    response = client.post(f"/api/products/{data.inactive_only.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {"detail": "Za ta izdelek ni aktivne recepture."}
    assert recipe_count(db, data.inactive_only) == before


def test_create_version_unique_conflict_returns_409_without_partial_insert(recipe_client, monkeypatch):
    client, db, data = recipe_client
    import app.api.recipes as recipes_api

    before = recipe_count(db, data.product)
    monkeypatch.setattr(recipes_api, "next_version", lambda db, product_id: 1)
    response = client.post(f"/api/products/{data.product.id}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {"detail": "Receptura se je medtem spremenila. Poskusi znova."}
    assert recipe_count(db, data.product) == before


def test_create_version_for_unknown_product_is_404(recipe_client):
    client, db, data = recipe_client
    missing = db.scalar(select(func.max(Product.id))) + 1
    response = client.post(f"/api/products/{missing}/recipe-versions", headers=auth(data.quality))
    assert response.status_code == 404
    assert response.json() == {"detail": "Izdelek ni najden."}


def test_save_replaces_items_and_output_qty(recipe_client):
    client, db, data = recipe_client
    created = create_version(client, data)
    created_at = created["created_at"]
    response = client.post(
        f"/api/recipe-versions/{created['id']}/save",
        headers=auth(data.quality),
        json={
            "output_qty": "2000.000",
            "items": [
                {"material_id": data.materials[0].id, "qty": "160.000"},
                {"material_id": data.extra_material.id, "qty": "5.000"},
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["version"] == 2
    assert result["created_at"] == created_at
    assert Decimal(result["output_qty"]) == Decimal("2000")
    assert item_state(db, created["id"]) == [
        (data.materials[0].id, Decimal("160.000")),
        (data.extra_material.id, Decimal("5.000")),
    ]
    assert db.get(Recipe, created["id"]).output_qty == Decimal("2000.000")


def test_save_rejects_active_recipe(recipe_client):
    client, db, data = recipe_client
    before = item_state(db, data.recipe.id)
    response = client.post(f"/api/recipe-versions/{data.recipe.id}/save",
                           headers=auth(data.quality), json=save_body(data))
    assert response.status_code == 409
    assert response.json() == {"detail": "Aktivne recepture ni mogoče urejati. Ustvari novo verzijo."}
    assert item_state(db, data.recipe.id) == before


def test_save_rejects_used_inactive_recipe(recipe_client):
    client, db, data = recipe_client
    before = item_state(db, data.used_recipe.id)
    response = client.post(f"/api/recipe-versions/{data.used_recipe.id}/save",
                           headers=auth(data.quality), json=save_body(data))
    assert response.status_code == 409
    assert response.json() == {"detail": "Uporabljene recepture ni mogoče urejati."}
    assert item_state(db, data.used_recipe.id) == before


def test_save_unknown_recipe_is_404(recipe_client):
    client, db, data = recipe_client
    missing = db.scalar(select(func.max(Recipe.id))) + 1
    response = client.post(f"/api/recipe-versions/{missing}/save",
                           headers=auth(data.quality), json=save_body(data))
    assert response.status_code == 404
    assert response.json() == {"detail": "Receptura ni najdena."}


def test_save_unknown_material_is_404_without_changes(recipe_client):
    client, db, data = recipe_client
    created = create_version(client, data)
    before = item_state(db, created["id"])
    missing = db.scalar(select(func.max(Material.id))) + 1
    response = client.post(
        f"/api/recipe-versions/{created['id']}/save",
        headers=auth(data.quality),
        json=save_body(data, items=[{"material_id": missing, "qty": "10.000"}]),
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Surovina ni najdena."}
    assert item_state(db, created["id"]) == before


@pytest.mark.parametrize("case", [
    "empty_items",
    "zero_qty",
    "negative_qty",
    "too_many_decimals",
    "invalid_qty_type",
    "zero_output",
    "negative_output",
    "duplicate_material",
    "extra_field",
])
def test_save_invalid_payload_is_rejected_without_changes(recipe_client, case):
    client, db, data = recipe_client
    created = create_version(client, data)
    before_items = item_state(db, created["id"])
    before_output = db.get(Recipe, created["id"]).output_qty
    item = {"material_id": data.materials[0].id, "qty": "80.000"}
    body = save_body(data)
    if case == "empty_items":
        body["items"] = []
    elif case == "zero_qty":
        body["items"] = [{**item, "qty": "0"}]
    elif case == "negative_qty":
        body["items"] = [{**item, "qty": "-1"}]
    elif case == "too_many_decimals":
        body["items"] = [{**item, "qty": "1.0001"}]
    elif case == "invalid_qty_type":
        body["items"] = [{**item, "qty": "abc"}]
    elif case == "zero_output":
        body["output_qty"] = "0"
    elif case == "negative_output":
        body["output_qty"] = "-1"
    elif case == "duplicate_material":
        body["items"] = [item, item]
    elif case == "extra_field":
        body["active"] = True
    response = client.post(f"/api/recipe-versions/{created['id']}/save",
                           headers=auth(data.quality), json=body)
    assert response.status_code == 422
    assert item_state(db, created["id"]) == before_items
    assert db.get(Recipe, created["id"]).output_qty == before_output


def test_recipe_versions_have_no_delete_route(recipe_client):
    client, _, data = recipe_client
    response = client.delete(f"/api/recipe-versions/{data.draft_recipe.id}", headers=auth(data.quality))
    assert response.status_code == 405


def test_activate_new_version_deactivates_previous_and_preserves_content(recipe_client):
    client, db, data = recipe_client
    created = create_version(client, data)
    client.post(
        f"/api/recipe-versions/{created['id']}/save",
        headers=auth(data.quality),
        json={
            "output_qty": "1500.000",
            "items": [{"material_id": data.materials[0].id, "qty": "120.000"}],
        },
    )
    old_items = item_state(db, data.recipe.id)
    old_output = db.get(Recipe, data.recipe.id).output_qty
    response = client.post(f"/api/recipe-versions/{created['id']}/activate",
                           headers=auth(data.quality))
    assert response.status_code == 200
    result = response.json()
    assert result["active"] is True
    assert result["editable"] is False
    assert result["activatable"] is False
    assert db.get(Recipe, data.recipe.id).active is False
    assert db.get(Recipe, created["id"]).active is True
    assert item_state(db, data.recipe.id) == old_items
    assert db.get(Recipe, data.recipe.id).output_qty == old_output
    active = db.scalar(select(func.count()).select_from(Recipe).where(
        Recipe.product_id == data.product.id, Recipe.active.is_(True),
    ))
    assert active == 1


def test_activate_already_active_recipe_is_409(recipe_client):
    client, _, data = recipe_client
    response = client.post(f"/api/recipe-versions/{data.recipe.id}/activate", headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {"detail": "Receptura je že aktivna."}


def test_activate_older_version_is_409(recipe_client):
    client, db, data = recipe_client
    older = create_version(client, data)
    newer = create_version(client, data)
    assert older["version"] == 2
    assert newer["version"] == 3
    response = client.post(f"/api/recipe-versions/{older['id']}/activate", headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {
        "detail": "Aktivirati je mogoče samo najnovejšo neuporabljeno verzijo recepture.",
    }
    assert db.get(Recipe, data.recipe.id).active is True
    assert db.get(Recipe, older["id"]).active is False


def test_activate_used_recipe_is_409(recipe_client):
    client, _, data = recipe_client
    response = client.post(f"/api/recipe-versions/{data.used_recipe.id}/activate",
                           headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {
        "detail": "Aktivirati je mogoče samo najnovejšo neuporabljeno verzijo recepture.",
    }


def test_activate_empty_recipe_is_409_and_keeps_previous_active(recipe_client):
    client, db, data = recipe_client
    created = create_version(client, data, product=data.no_recipe)
    response = client.post(f"/api/recipe-versions/{created['id']}/activate",
                           headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {"detail": "Receptura mora vsebovati vsaj eno postavko."}
    assert db.get(Recipe, created["id"]).active is False


def test_activate_unique_conflict_rolls_back(recipe_client, monkeypatch):
    client, db, data = recipe_client

    def fail_commit(self):
        error = SimpleNamespace(
            sqlstate="23505",
            diag=SimpleNamespace(constraint_name="uq_recipe_active_product"),
        )
        raise IntegrityError("insert recipe", {}, error)

    monkeypatch.setattr(type(db), "commit", fail_commit)
    response = client.post(f"/api/recipe-versions/{data.draft_recipe.id}/activate",
                           headers=auth(data.quality))
    assert response.status_code == 409
    assert response.json() == {"detail": "Aktivacije ni bilo mogoče izvesti. Poskusi znova."}
    monkeypatch.undo()
    db.rollback()
    assert db.get(Recipe, data.draft_recipe.id).active is False
    active = db.scalar(select(func.count()).select_from(Recipe).where(
        Recipe.product_id == data.draft_product.id, Recipe.active.is_(True),
    ))
    assert active == 1


def test_recipe_route_permissions(recipe_client):
    client, db, data = recipe_client
    save_path = f"/api/recipe-versions/{data.inactive_recipe.id}/save"
    activate_path = f"/api/recipe-versions/{data.draft_recipe.id}/activate"
    for role in Role:
        data.quality.role = role
        db.flush()
        role_auth = auth(data.quality)
        expected = 200 if role == Role.quality else 403
        assert client.get("/api/lookup/recipe-products", headers=role_auth).status_code == expected
        assert client.get(f"/api/products/{data.product.id}/recipe-versions",
                          headers=role_auth).status_code == expected
        assert client.get(f"/api/recipe-versions/{data.recipe.id}",
                          headers=role_auth).status_code == expected
        created = client.post(f"/api/products/{data.product.id}/recipe-versions", headers=role_auth)
        assert created.status_code == (201 if role == Role.quality else 403)
        assert client.post(save_path, headers=role_auth, json=save_body(data)).status_code == expected
        assert client.post(activate_path, headers=role_auth).status_code == expected


def route_request(data, route):
    if route == "product_lookup":
        return "GET", "/api/lookup/recipe-products", None
    if route == "version_list":
        return "GET", f"/api/products/{data.product.id}/recipe-versions", None
    if route == "version_detail":
        return "GET", f"/api/recipe-versions/{data.recipe.id}", None
    if route == "version_create":
        return "POST", f"/api/products/{data.product.id}/recipe-versions", None
    if route == "version_save":
        return "POST", f"/api/recipe-versions/{data.inactive_recipe.id}/save", save_body(data)
    return "POST", f"/api/recipe-versions/{data.draft_recipe.id}/activate", None


@pytest.mark.parametrize("case", ["missing", "invalid", "expired", "inactive"])
@pytest.mark.parametrize("route", [
    "product_lookup",
    "version_list",
    "version_detail",
    "version_create",
    "version_save",
    "version_activate",
])
def test_recipe_routes_require_valid_active_login(recipe_client, case, route):
    client, db, data = recipe_client
    headers = auth(data.quality)
    if case == "missing":
        headers = {}
    elif case == "invalid":
        headers = {"Authorization": "Bearer invalid-token"}
    elif case == "expired":
        now = datetime.now(timezone.utc)
        token = jwt.encode(
            {
                "sub": str(data.quality.id),
                "role": "quality",
                "iat": now - timedelta(hours=2),
                "exp": now - timedelta(hours=1),
            },
            JWT_SECRET,
            algorithm="HS256",
        )
        headers = {"Authorization": f"Bearer {token}"}
    else:
        data.quality.active = False
        db.flush()
    method, path, body = route_request(data, route)
    response = client.request(method, path, headers=headers, json=body)
    assert response.status_code == 401


def test_existing_order_keeps_recipe_version_after_new_version_activation(recipe_client):
    client, _, data = recipe_client
    created_order = client.post("/api/orders", headers=auth(data.planner), json={
        "product_id": data.product.id,
        "planned_qty": 500,
        "planned_date": data.today.isoformat(),
    })
    assert created_order.status_code == 201
    order = created_order.json()
    assert order["recipe_id"] == data.recipe.id
    old_requirements = order["requirements"]

    created = create_version(client, data)
    saved = client.post(
        f"/api/recipe-versions/{created['id']}/save",
        headers=auth(data.quality),
        json={
            "output_qty": "500.000",
            "items": [{"material_id": data.materials[0].id, "qty": "900.000"}],
        },
    )
    assert saved.status_code == 200
    activated = client.post(f"/api/recipe-versions/{created['id']}/activate",
                            headers=auth(data.quality))
    assert activated.status_code == 200

    orders = client.get("/api/orders", headers=auth(data.planner))
    assert orders.status_code == 200
    existing = next(item for item in orders.json() if item["id"] == order["id"])
    assert existing["recipe_id"] == data.recipe.id
    assert existing["recipe_version"] == 1
    assert existing["requirements"] == old_requirements
