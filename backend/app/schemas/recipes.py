# — sheme za verzije receptur in njihove postavke.
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, model_validator

from app.models import MaterialType
from app.schemas.inventory import Quantity, RecordId


class RecipeItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    material_id: RecordId
    qty: Quantity


class RecipeVersionSave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    output_qty: Quantity
    items: list[RecipeItemIn]

    @model_validator(mode="after")
    def validate_items(self):
        if not self.items:
            raise ValueError("Receptura mora vsebovati vsaj eno postavko.")
        material_ids = [item.material_id for item in self.items]
        if len(material_ids) != len(set(material_ids)):
            raise ValueError("Surovina se v recepturi ne sme ponoviti.")
        return self


class RecipeItemOut(BaseModel):
    material_id: int
    material_name: str
    material_type: MaterialType
    unit: str
    qty: Decimal


class RecipeVersionSummary(BaseModel):
    id: int
    version: int
    output_qty: Decimal
    active: bool
    created_at: datetime
    used_in_orders: bool
    editable: bool
    activatable: bool


class RecipeVersionOut(RecipeVersionSummary):
    product_id: int
    product_name: str
    product_unit: str
    items: list[RecipeItemOut]
