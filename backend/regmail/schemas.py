"""Request bodies accepted by the API (validated by Pydantic)."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

Language = Literal["en", "si", "ta"]


class LoginIn(BaseModel):
    username: str
    password: str


# --------------------------------------------------------------------------- intake
class PartyIn(BaseModel):
    name: str = ""
    house_number: str = ""
    street: str = ""
    locality: str = ""
    city: str = ""
    region: str = ""
    postcode: str = ""
    country: str = ""
    raw_text: str = ""


class NotificationIn(BaseModel):
    channel: Literal["email", "sms", "none"] = "none"
    contact: str = ""
    language: Language = "en"
    updates: Literal["key", "all", "none"] = "key"

    @field_validator("contact")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()


class ServiceIn(BaseModel):
    advice_of_delivery: bool = False
    insured_value_lkr: float | None = None


class DraftUpdate(BaseModel):
    sender: PartyIn | None = None
    recipient: PartyIn | None = None
    notification: NotificationIn | None = None
    service: ServiceIn | None = None
    experiment_config: Literal["B0", "B1", "P1"] | None = None
    destination_office_id: str | None = None


class ConfirmFieldsIn(BaseModel):
    confirmed_fields: list[str]


class CropIn(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(gt=0, le=1)
    h: float = Field(gt=0, le=1)


class OcrIn(BaseModel):
    mode: Literal["B1", "P1"] = "P1"
    target: Literal["recipient", "sender"] = "recipient"
    crop: CropIn | None = None
    rotate: Literal[0, 90, 180, 270] = 0
    script_hint: Literal["auto", "si", "ta", "en"] = "auto"
    writing: Literal["auto", "handwritten", "printed"] = "auto"


class ParseIn(BaseModel):
    text: str = Field(max_length=2000)


class NormalizeIn(BaseModel):
    text: str = Field(max_length=2000)
    use_llm: bool = False


class CaptureIn(BaseModel):
    device_id: str
    flash: bool = False


class PairWeightIn(BaseModel):
    device_id: str


class ManualWeightIn(BaseModel):
    grams: float = Field(gt=0, le=5000)
    reason: str = Field(min_length=5, max_length=300)
    instrument: str = Field(min_length=2, max_length=120)


class QuoteIn(BaseModel):
    advice_of_delivery: bool = False
    insured_value_lkr: float | None = None


class PaymentIn(BaseModel):
    method: Literal["cash", "card", "other"]
    amount_lkr: str
    reference: str = ""


class AcceptIn(BaseModel):
    quote_id: str
    payment: PaymentIn


class LabelVerifyIn(BaseModel):
    scanned_value: str


class ReasonIn(BaseModel):
    reason: str = Field(min_length=3, max_length=300)


# --------------------------------------------------------------------------- field events
class AcknowledgementIn(BaseModel):
    type: Literal["signature", "recipient_name", "otp", "paper_sheet", "none"] = "none"
    recipient_name: str = ""
    relationship: str = ""
    signature_svg: str = Field(default="", max_length=60_000)
    reference: str = ""
    # identity seen at the door or the counter (only the last 4 characters of the NIC/ID are kept)
    id_checked: bool = False
    id_last4: str = Field(default="", max_length=4)


class ScanIn(BaseModel):
    event_id: str = Field(min_length=8, max_length=64)
    item_id: str
    requested_status: str
    captured_at: datetime
    expected_revision: int | None = None
    device_id: str = ""
    client_version: str = ""
    offline: bool = False
    acknowledgement: AcknowledgementIn | None = None
    reason: str = ""
    exception_reason: str = ""
    notes: str = Field(default="", max_length=500)


class ScanBatchIn(BaseModel):
    events: list[ScanIn] = Field(max_length=200)


class ReviewIn(BaseModel):
    action: Literal["approve", "reject"]
    reason: str = Field(min_length=3, max_length=300)


class ReadingIn(BaseModel):
    seq: int
    boot_id: str
    uptime_ms: int
    captured_at: datetime | None = None
    net_g: float | None = None
    raw: int | None = None
    spread_g: float | None = None
    stable: bool = False
    loaded: bool = False
    placement_id: int = 0
    calibration_id: str = ""
    sensor_ok: bool = True
    needs_tare: bool = False  # device lost its zero (e.g. after a restart) and refuses to weigh
    sample_count: int = 0
    rssi: int | None = None
    fw: str = ""
    ip: str = ""
    camera_ok: bool | None = None


class CommandResultIn(BaseModel):
    status: Literal["done", "failed"]
    result: dict = {}


class DeviceCommandIn(BaseModel):
    type: Literal["tare", "calibrate", "capture", "set_config", "reboot", "identify"]
    params: dict = {}


class DeviceCreateIn(BaseModel):
    device_id: str = Field(pattern=r"^[A-Z0-9][A-Z0-9-]{2,31}$")
    office_id: str
    description: str = ""


class TrialIn(BaseModel):
    reference_g: float = Field(gt=0, le=5000)
    condition: str = Field(default="centre", max_length=60)
    note: str = Field(default="", max_length=200)


class CalibrationUncertaintyIn(BaseModel):
    expanded_uncertainty_g: float = Field(gt=0, le=50)
    evidence: str = Field(min_length=5, max_length=300)


# --------------------------------------------------------------------------- admin
class UserCreateIn(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9_.-]{3,32}$")
    full_name: str
    role: Literal["admin", "postmaster", "counter_officer", "hub_officer", "postman"]
    office_id: str
    password: str = Field(min_length=8)
    beat_postcodes: list[str] = []


# --------------------------------------------------------------------------- postal directory, routing, handling
Objective = Literal["shortest_distance", "fewest_transfers"]


class ResolveIn(BaseModel):
    recipient: PartyIn


class DestinationIn(BaseModel):
    office_id: str
    reason: str = Field(default="", max_length=300)
    method: Literal["resolver", "staff_selected", "staff_override"] = "staff_selected"


class RoutePlanIn(BaseModel):
    origin_office_id: str
    destination_office_id: str
    objective: Objective | None = None
    network: Literal["operational", "simulation"] | None = None


class HandlingScanIn(BaseModel):
    event_id: str = Field(min_length=8, max_length=64)
    tracking_id: str = Field(min_length=4, max_length=40)
    captured_at: datetime | None = None
    to_office_id: str | None = None
    device_id: str = ""
    notes: str = Field(default="", max_length=500)


class RerouteIn(BaseModel):
    reason: str = Field(min_length=5, max_length=300)
    objective: Objective | None = None


class NextOfficeIn(BaseModel):
    """The office the letter goes to next, as chosen by staff (from the suggestions or any other office)."""
    office_id: str = Field(min_length=2, max_length=40)
    source: Literal["route", "learned", "office_default", "direct", "manual"] = "manual"


class DispatchOfficeIn(BaseModel):
    """The office this office usually sends its outgoing mail to (its sorting office); empty to clear."""
    office_id: str | None = None
    evidence: str = Field(min_length=5, max_length=300)


class RouteConfirmIn(BaseModel):
    """Offices in order, from the office where the letter is (your office) to the final delivery office."""
    stop_office_ids: list[str] = Field(min_length=2, max_length=12)
    reason: str = Field(min_length=5, max_length=300)
    draft_id: str | None = None


class AddressCorrectionIn(BaseModel):
    recipient: PartyIn
    destination_office_id: str
    reason: str = Field(min_length=5, max_length=300)


class ReturnIn(BaseModel):
    event_id: str = Field(min_length=8, max_length=64)
    reason: str = Field(min_length=3, max_length=300)
    return_office_id: str | None = None
    selection_reason: str = Field(default="", max_length=300)
    early_return: bool = False      # start before the collection hold ends (the reason must say why)


class CollectIn(BaseModel):
    """The addressee (or an authorised agent) collects the letter at the delivery office counter."""
    event_id: str = Field(min_length=8, max_length=64)
    acknowledgement: AcknowledgementIn


class BagIn(BaseModel):
    """Close a bag: several letters to the same next office, dispatched with one list."""
    event_id: str = Field(min_length=8, max_length=64)
    to_office_id: str
    tracking_ids: list[str] = Field(min_length=1, max_length=300)


class BagReceiveIn(BaseModel):
    event_id: str = Field(min_length=8, max_length=64)
    scanned_tracking_ids: list[str] | None = None   # optional check of the contents against the list


class ExceptionIn(BaseModel):
    code: Literal["MISSORTED", "OFFICE_CLOSED", "DAMAGED", "ADDRESS_PROBLEM", "DELAYED", "OTHER"]
    message: str = Field(min_length=3, max_length=400)


class ResolveExceptionIn(BaseModel):
    resolution: str = Field(min_length=3, max_length=300)


class LocalityMappingIn(BaseModel):
    name_en: str = Field(min_length=2, max_length=120)
    name_si: str = ""
    name_ta: str = ""
    kind: Literal["locality", "junction", "landmark", "postal_town", "non_delivery_office_area", "estate", "village"] = "locality"
    postcode: str = ""
    district_code: str = ""
    named_office_id: str | None = None
    delivery_office_id: str | None = None
    status: Literal["verified", "inferred", "unresolved", "rejected"] = "unresolved"
    evidence: str = Field(min_length=5, max_length=400)


class LocalityMappingUpdate(BaseModel):
    delivery_office_id: str | None = None
    status: Literal["verified", "inferred", "unresolved", "rejected"] | None = None
    name_si: str | None = None
    name_ta: str | None = None
    evidence: str = Field(min_length=5, max_length=400)


class ConnectionIn(BaseModel):
    from_office_id: str
    to_office_id: str
    services: list[str] = ["registered_letter"]
    active: bool = True
    effective_from: datetime | None = None
    effective_to: datetime | None = None
    distance_km: float | None = Field(default=None, gt=0, le=2000)
    distance_basis: str = Field(default="", max_length=200)
    travel_minutes: int | None = Field(default=None, gt=0, le=10_000)
    processing_minutes: int | None = Field(default=None, ge=0, le=10_000)
    dispatch_schedule: list[dict] = []
    dataset: Literal["operational", "simulation"] = "operational"
    verification_status: Literal["verified", "unverified", "simulation"] = "unverified"
    evidence: str = Field(min_length=5, max_length=400)


class ConnectionUpdate(BaseModel):
    active: bool | None = None
    effective_to: datetime | None = None
    distance_km: float | None = Field(default=None, gt=0, le=2000)
    distance_basis: str | None = None
    travel_minutes: int | None = None
    processing_minutes: int | None = None
    dispatch_schedule: list[dict] | None = None
    services: list[str] | None = None
    verification_status: Literal["verified", "unverified", "simulation"] | None = None
    evidence: str = Field(min_length=5, max_length=400)


class RuleIn(BaseModel):
    type: Literal["mandatory_hub", "service_restriction", "direction_restriction", "office_closed"]
    hub_office_id: str | None = None
    office_id: str | None = None
    from_office_id: str | None = None
    to_office_id: str | None = None
    origin: dict = {}
    destination: dict = {}
    services: list[str] = []
    allowed_services: list[str] = []
    sequence: int = 0
    active: bool = True
    effective_from: datetime | None = None
    effective_to: datetime | None = None
    dataset: Literal["operational", "simulation"] = "operational"
    verification_status: Literal["verified", "unverified", "simulation"] = "unverified"
    evidence: str = Field(min_length=5, max_length=400)


class RuleUpdate(BaseModel):
    active: bool | None = None
    effective_to: datetime | None = None
    verification_status: Literal["verified", "unverified", "simulation"] | None = None
    evidence: str = Field(min_length=5, max_length=400)


class DirectoryOfficeUpdate(BaseModel):
    operational_status: Literal["open", "temporarily_closed", "closed", "unknown"] | None = None
    delivery_capability: Literal["delivery", "non_delivery", "unknown"] | None = None
    name_si: str | None = None
    name_ta: str | None = None
    aliases: list[str] | None = None
    active: bool | None = None
    evidence: str = Field(min_length=5, max_length=400)
