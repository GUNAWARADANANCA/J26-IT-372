"""Application settings, read from environment variables (and backend/.env if present)."""
from __future__ import annotations

import logging
import os
import secrets
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
log = logging.getLogger(__name__)


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (KEY=VALUE lines); real environment variables win."""
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _bool(name: str, default: bool) -> bool:
    return os.environ.get(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


def _float(name: str, default: float) -> float:
    return float(os.environ.get(name, default))


def _list(name: str, default: str) -> list[str]:
    return [v.strip() for v in os.environ.get(name, default).split(",") if v.strip()]


@dataclass
class Settings:
    mongodb_uri: str
    mongodb_db: str
    jwt_secret: str
    jwt_expire_minutes: int
    cors_origins: list[str]
    storage_dir: Path
    public_base_url: str
    tracking_prefix: str

    # OCR / address processing
    tesseract_cmd: str
    llm_provider: str
    ollama_url: str
    ollama_model: str

    # Weighing (proposal section 3.9)
    weight_min_g: float
    weight_max_g: float
    reading_max_age_s: float
    default_uncertainty_g: float
    device_offline_after_s: float

    # Notifications (proposal section 3.11)
    email_adapter: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from: str
    resend_api_key: str
    resend_from: str
    outbox_worker_enabled: bool
    outbox_poll_seconds: float
    outbox_max_attempts: int
    outbox_fault_mode: str

    # Demo data
    demo_seed: bool
    demo_password: str
    seed_device_id: str
    seed_device_key: str

    # Postal directory, routing and office handling
    routing_network: str = "operational"          # operational | simulation (demonstration links)
    routing_objective: str = "shortest_distance"  # shortest_distance | fewest_transfers
    routing_distance_fallback: bool = True         # no distances recorded -> fewest transfers, labelled as such
    failed_delivery_hold_days: int = 7             # days a letter waits for collection after a failed delivery (confirm with SL Post)
    login_max_failures: int = 5                    # wrong passwords in a row before the account is locked for a while
    login_lock_minutes: int = 15
    reserve_destination_reference: bool = True    # reserve (EXPECTED) a destination handling reference at registration
    handling_ref_prefix: str = "HR"
    postal_autoload: bool = True                  # load the sourced office directory at start-up if missing

    extras: dict = field(default_factory=dict)


def database_name(uri: str) -> str:
    """MONGODB_DB, else the database named in the connection string (".../<database>"), else the old default."""
    explicit = os.environ.get("MONGODB_DB", "").strip()
    if explicit:
        return explicit
    hosts_and_path = uri.split("://", 1)[-1].split("@", 1)[-1]
    path = hosts_and_path.split("/", 1)[1] if "/" in hosts_and_path else ""
    return path.split("?", 1)[0].strip() or "postassist_registered_mail"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    _load_dotenv(BACKEND_ROOT / ".env")
    secret = os.environ.get("JWT_SECRET", "")
    if not secret:
        secret = secrets.token_urlsafe(48)
        log.warning("JWT_SECRET is not set; using a random secret (sessions end when the server restarts)")
    storage = Path(os.environ.get("STORAGE_DIR", BACKEND_ROOT / "storage"))
    storage.mkdir(parents=True, exist_ok=True)
    return Settings(
        mongodb_uri=os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017"),
        mongodb_db=database_name(os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017")),
        jwt_secret=secret,
        jwt_expire_minutes=int(os.environ.get("JWT_EXPIRE_MINUTES", 720)),
        cors_origins=_list("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"),
        storage_dir=storage,
        public_base_url=os.environ.get("PUBLIC_BASE_URL", "http://localhost:5173").rstrip("/"),
        tracking_prefix=os.environ.get("TRACKING_PREFIX", "PA-DEMO"),
        tesseract_cmd=os.environ.get("TESSERACT_CMD", ""),
        llm_provider=os.environ.get("LLM_PROVIDER", "none").lower(),
        ollama_url=os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434"),
        ollama_model=os.environ.get("OLLAMA_MODEL", "gemma3:4b"),
        weight_min_g=_float("WEIGHT_MIN_G", 5),
        weight_max_g=_float("WEIGHT_MAX_G", 500),
        reading_max_age_s=_float("READING_MAX_AGE_S", 3),
        default_uncertainty_g=_float("DEFAULT_WEIGHT_UNCERTAINTY_G", 2.0),
        device_offline_after_s=_float("DEVICE_OFFLINE_AFTER_S", 10),
        email_adapter=os.environ.get("NOTIFY_EMAIL_ADAPTER", "file").lower(),
        smtp_host=os.environ.get("SMTP_HOST", ""),
        smtp_port=int(os.environ.get("SMTP_PORT", 587)),
        smtp_user=os.environ.get("SMTP_USER", ""),
        smtp_password=os.environ.get("SMTP_PASSWORD", ""),
        smtp_from=os.environ.get("SMTP_FROM", "PostAssist LK <no-reply@example.test>"),
        resend_api_key=os.environ.get("RESEND_API_KEY", ""),
        resend_from=os.environ.get("RESEND_FROM", ""),
        outbox_worker_enabled=_bool("OUTBOX_WORKER_ENABLED", True),
        outbox_poll_seconds=_float("OUTBOX_POLL_SECONDS", 2),
        outbox_max_attempts=int(os.environ.get("OUTBOX_MAX_ATTEMPTS", 6)),
        outbox_fault_mode=os.environ.get("OUTBOX_FAULT_MODE", "none").lower(),
        demo_seed=_bool("DEMO_SEED", True),
        demo_password=os.environ.get("DEMO_PASSWORD", "PostAssist#2026"),
        seed_device_id=os.environ.get("SEED_DEVICE_ID", "SCALECAM-01"),
        seed_device_key=os.environ.get("SEED_DEVICE_KEY", ""),
        routing_network=os.environ.get("ROUTING_NETWORK", "operational").lower(),
        routing_objective=os.environ.get("ROUTING_OBJECTIVE", "shortest_distance").lower(),
        routing_distance_fallback=_bool("ROUTING_DISTANCE_FALLBACK", True),
        failed_delivery_hold_days=int(os.environ.get("FAILED_DELIVERY_HOLD_DAYS", "7")),
        login_max_failures=int(os.environ.get("LOGIN_MAX_FAILURES", "5")),
        login_lock_minutes=int(os.environ.get("LOGIN_LOCK_MINUTES", "15")),
        reserve_destination_reference=_bool("RESERVE_DESTINATION_REFERENCE", True),
        handling_ref_prefix=os.environ.get("HANDLING_REF_PREFIX", "HR").upper(),
        postal_autoload=_bool("POSTAL_AUTOLOAD", True),
    )
