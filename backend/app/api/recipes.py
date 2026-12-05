# — branje, ustvarjanje, urejanje in aktivacija verzij receptur.
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.api.dependencies import require_roles
from app.database import get_db
from app.models import Material, Product, ProductionOrder, Recipe, RecipeItem, Role, User
from app.schemas.orders import ProductOption
from app.schemas.recipes import RecipeItemOut, RecipeVersionOut, RecipeVersionSave, RecipeVersionSummary


router = APIRouter(prefix="/api", tags=["Recepture"])
PathId = Annotated[int, Path(gt=0, le=2147483647)]


def recipe_items():
    return selectinload(Recipe.items).joinedload(RecipeItem.material)


def next_version(db: Session, product_id: int) -> int:
    return (db.scalar(select(func.max(Recipe.version)).where(Recipe.product_id == product_id)) or 0) + 1


def max_version(db: Session, product_id: int) -> int:
    return db.scalar(select(func.max(Recipe.version)).where(Recipe.product_id == product_id)) or 0


def used_recipe_ids(db: Session, recipe_ids: set[int]) -> set[int]:
    if not recipe_ids:
        return set()
    return set(db.scalars(select(ProductionOrder.recipe_id).where(
        ProductionOrder.recipe_id.in_(recipe_ids),
    ).distinct()).all())


def is_used(db: Session, recipe_id: int) -> bool:
    return db.scalar(select(ProductionOrder.id).where(ProductionOrder.recipe_id == recipe_id).limit(1)) is not None


def unique_violation(error: IntegrityError, constraint: str) -> bool:
    return (
        getattr(error.orig, "sqlstate", None) == "23505"
        and getattr(getattr(error.orig, "diag", None), "constraint_name", None) == constraint
    )


def load_recipe(db: Session, recipe_id: int) -> Recipe | None:
    return db.scalar(select(Recipe).where(Recipe.id == recipe_id).options(
        recipe_items(),
    ).execution_options(populate_existing=True))


def recipe_product(db: Session, recipe: Recipe) -> Product:
    product = db.get(Product, recipe.product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Izdelek ni najden.")
    return product


def version_summary(recipe: Recipe, used: bool, latest: int) -> RecipeVersionSummary:
    editable = not recipe.active and not used
    return RecipeVersionSummary(
        id=recipe.id,
        version=recipe.version,
        output_qty=recipe.output_qty,
        active=recipe.active,
        created_at=recipe.created_at,
        used_in_orders=used,
        editable=editable,
        activatable=editable and recipe.version == latest and bool(recipe.items),
    )


def version_detail(recipe: Recipe, product: Product, used: bool, latest: int) -> RecipeVersionOut:
    summary = version_summary(recipe, used, latest)
    return RecipeVersionOut(
        **summary.model_dump(),
        product_id=product.id,
        product_name=product.name,
        product_unit=product.unit,
        items=[RecipeItemOut(
            material_id=item.material_id,
            material_name=item.material.name,
            material_type=item.material.type,
            unit=item.material.unit,
            qty=item.qty,
        ) for item in recipe.items],
    )


@router.get("/lookup/recipe-products", response_model=list[ProductOption])
def recipe_products(user: User = Depends(require_roles(Role.quality)), db: Session = Depends(get_db)):
    return db.scalars(select(Product).order_by(Product.name, Product.id)).all()


@router.get("/products/{product_id}/recipe-versions", response_model=list[RecipeVersionSummary])
def recipe_versions(
    product_id: PathId,
    user: User = Depends(require_roles(Role.quality)),
    db: Session = Depends(get_db),
):
    if db.get(Product, product_id) is None:
        raise HTTPException(status_code=404, detail="Izdelek ni najden.")
    recipes = db.scalars(select(Recipe).where(Recipe.product_id == product_id).options(
        selectinload(Recipe.items),
    ).order_by(Recipe.version.desc())).all()
    latest = max((recipe.version for recipe in recipes), default=0)
    used = used_recipe_ids(db, {recipe.id for recipe in recipes})
    return [version_summary(recipe, recipe.id in used, latest) for recipe in recipes]


@router.get("/recipe-versions/{recipe_id}", response_model=RecipeVersionOut)
def recipe_version(
    recipe_id: PathId,
    user: User = Depends(require_roles(Role.quality)),
    db: Session = Depends(get_db),
):
    recipe = load_recipe(db, recipe_id)
    if recipe is None:
        raise HTTPException(status_code=404, detail="Receptura ni najdena.")
    return version_detail(recipe, recipe_product(db, recipe), is_used(db, recipe.id), max_version(db, recipe.product_id))


@router.post("/products/{product_id}/recipe-versions", response_model=RecipeVersionOut, status_code=status.HTTP_201_CREATED)
def create_recipe_version(
    product_id: PathId,
    user: User = Depends(require_roles(Role.quality)),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Izdelek ni najden.")
    active = db.scalar(select(Recipe).where(
        Recipe.product_id == product_id, Recipe.active.is_(True),
    ).options(recipe_items()))
    if active is None:
        if db.scalar(select(Recipe.id).where(Recipe.product_id == product_id).limit(1)) is not None:
            raise HTTPException(status_code=409, detail="Za ta izdelek ni aktivne recepture.")
        version = 1
        output_qty = Decimal("1.000")
        source_items = []
    else:
        version = next_version(db, product_id)
        output_qty = active.output_qty
        source_items = [(item.material_id, item.qty) for item in active.items]
    recipe = Recipe(product_id=product_id, version=version, output_qty=output_qty, active=False)
    try:
        db.add(recipe)
        db.flush()
        db.add_all([RecipeItem(recipe_id=recipe.id, material_id=material_id, qty=qty)
                    for material_id, qty in source_items])
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if unique_violation(error, "uq_recipe_product_version"):
            raise HTTPException(status_code=409, detail="Receptura se je medtem spremenila. Poskusi znova.") from None
        raise
    except Exception:
        db.rollback()
        raise
    created = load_recipe(db, recipe.id)
    return version_detail(created, product, False, max_version(db, product_id))


@router.post("/recipe-versions/{recipe_id}/save", response_model=RecipeVersionOut)
def save_recipe_version(
    recipe_id: PathId,
    data: RecipeVersionSave,
    user: User = Depends(require_roles(Role.quality)),
    db: Session = Depends(get_db),
):
    try:
        recipe = db.scalar(select(Recipe).where(Recipe.id == recipe_id).with_for_update())
        if recipe is None:
            raise HTTPException(status_code=404, detail="Receptura ni najdena.")
        if recipe.active:
            raise HTTPException(status_code=409, detail="Aktivne recepture ni mogoče urejati. Ustvari novo verzijo.")
        if is_used(db, recipe.id):
            raise HTTPException(status_code=409, detail="Uporabljene recepture ni mogoče urejati.")
        material_ids = {item.material_id for item in data.items}
        found = set(db.scalars(select(Material.id).where(Material.id.in_(material_ids))).all())
        if found != material_ids:
            raise HTTPException(status_code=404, detail="Surovina ni najdena.")
        recipe.output_qty = data.output_qty
        db.execute(delete(RecipeItem).where(RecipeItem.recipe_id == recipe.id))
        db.add_all([RecipeItem(recipe_id=recipe.id, material_id=item.material_id, qty=item.qty)
                    for item in data.items])
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as error:
        db.rollback()
        if unique_violation(error, "uq_recipe_item_material"):
            raise HTTPException(status_code=409, detail="Surovina se v recepturi ne sme ponoviti.") from None
        raise
    except Exception:
        db.rollback()
        raise
    recipe = load_recipe(db, recipe_id)
    return version_detail(recipe, recipe_product(db, recipe), is_used(db, recipe.id), max_version(db, recipe.product_id))


@router.post("/recipe-versions/{recipe_id}/activate", response_model=RecipeVersionOut)
def activate_recipe_version(
    recipe_id: PathId,
    user: User = Depends(require_roles(Role.quality)),
    db: Session = Depends(get_db),
):
    try:
        recipe = db.scalar(select(Recipe).where(Recipe.id == recipe_id).with_for_update())
        if recipe is None:
            raise HTTPException(status_code=404, detail="Receptura ni najdena.")
        product = db.scalar(select(Product).where(Product.id == recipe.product_id).with_for_update())
        if product is None:
            raise HTTPException(status_code=404, detail="Izdelek ni najden.")
        latest = max_version(db, recipe.product_id)
        if recipe.active:
            raise HTTPException(status_code=409, detail="Receptura je že aktivna.")
        if is_used(db, recipe.id) or recipe.version != latest:
            raise HTTPException(
                status_code=409,
                detail="Aktivirati je mogoče samo najnovejšo neuporabljeno verzijo recepture.",
            )
        if db.scalar(select(RecipeItem.id).where(RecipeItem.recipe_id == recipe.id).limit(1)) is None:
            raise HTTPException(status_code=409, detail="Receptura mora vsebovati vsaj eno postavko.")
        current = db.scalar(select(Recipe).where(
            Recipe.product_id == recipe.product_id, Recipe.active.is_(True),
        ).with_for_update())
        if current is not None and current.id != recipe.id:
            current.active = False
        recipe.active = True
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as error:
        db.rollback()
        if unique_violation(error, "uq_recipe_active_product"):
            raise HTTPException(status_code=409, detail="Aktivacije ni bilo mogoče izvesti. Poskusi znova.") from None
        raise
    except Exception:
        db.rollback()
        raise
    recipe = load_recipe(db, recipe_id)
    return version_detail(recipe, recipe_product(db, recipe), is_used(db, recipe.id), max_version(db, recipe.product_id))
