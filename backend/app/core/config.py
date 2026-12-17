from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "nomax"
    APP_ENV: str = "local"
    DEBUG: bool = False

    # Public origin used in robots.txt and sitemap.xml absolute URLs.
    SITE_URL: str = "http://localhost:8080"

    # Each owner may register this many active businesses. The profile hides
    # the "new business" action once the limit is reached.
    MAX_BUSINESSES_PER_OWNER: int = 1

    # Gallery photos allowed per business. The wizard reads this value from
    # `/me/businesses` so the UI and API stay in sync.
    MAX_BUSINESS_IMAGES: int = 6

    # Only this many subcategory tags are shown in the add-business form; the
    # rest stay search-only and are attached automatically.
    MAX_VISIBLE_SUBCATEGORY_TAGS: int = 6

    DATABASE_URL: str = "postgresql+asyncpg://nomax:secret@localhost:5432/nomax"
    DATABASE_ECHO: bool = False

    REDIS_URL: str = "redis://localhost:6379/0"

    JWT_SECRET: str = "nomax-local-dev-secret-change-me-please-0123456789abcdef"
    # Access tokens are short-lived and refreshed silently. The refresh token
    # (rotated on every refresh) is what sets the session lifetime, so this is
    # a sliding one-year window for active users.
    JWT_ACCESS_TTL_MINUTES: int = 15
    JWT_REFRESH_TTL_DAYS: int = 365

    OTP_TTL_SECONDS: int = 120
    # 0 disables request throttling; development overrides set this to 0.
    OTP_RATE_LIMIT_PER_HOUR: int = 3
    OTP_MAX_ATTEMPTS: int = 5

    # Shahkar (api.ir): mobile ↔ national-ID ownership match. An empty key
    # only occurs in development, where the check passes locally.
    SHAHKAR_API_URL: str = "https://s.api.ir/api/sw1/Shahkar"
    SHAHKAR_API_KEY: str = ""
    SHAHKAR_TIMEOUT_SECONDS: float = 10.0

    # Brute-force and SMS-cost protection.
    PASSWORD_MIN_LENGTH: int = 8
    # After this many failed logins the phone is blocked for PASSWORD_BLOCK_SECONDS.
    PASSWORD_MAX_ATTEMPTS: int = 5
    PASSWORD_BLOCK_SECONDS: int = 900
    # Per-IP budgets: password logins are a cheap DB check (bots), register
    # spends a metered Shahkar inquiry, so it gets the tighter cap.
    LOGIN_RATE_LIMIT_PER_HOUR: int = 30
    REGISTER_RATE_LIMIT_PER_HOUR: int = 5
    CHECK_RATE_LIMIT_PER_HOUR: int = 60

    SMS_PROVIDER: str = "console"
    # Mellipayamak shared-service (pattern) endpoint. The message body is a
    # pre-approved template identified by SMS_OTP_BODY_ID.
    SMS_API_URL: str = "https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber"
    SMS_USERNAME: str = ""
    SMS_PASSWORD: str = ""
    SMS_OTP_BODY_ID: int = 0
    SMS_TIMEOUT_SECONDS: float = 8.0
    SMS_MAX_ATTEMPTS: int = 2

    DEV_OTP_ENABLED: bool = True

    # ArvanCloud S3 (S3-compatible). When the credentials are empty, local
    # development falls back to UPLOAD_DIR; production compose requires them.
    S3_ENDPOINT_URL: str = "https://s3.ir-thr-at1.arvanstorage.ir"
    S3_REGION: str = "ir-thr-at1"
    S3_ACCESS_KEY: str = ""
    S3_SECRET_KEY: str = ""
    S3_BUCKET_PUBLIC: str = "nomax-public"
    S3_BUCKET_PRIVATE: str = "nomax-private"
    S3_PUBLIC_URL: str = ""
    S3_ADDRESSING_STYLE: str = "path"
    S3_HEALTHCHECK_TTL_SECONDS: int = 30
    S3_PRESIGN_TTL_SECONDS: int = 900
    S3_PUBLIC_READ_ACL: bool = True
    UPLOAD_DIR: str = "/tmp/nomax/uploads"

    # Database backup/restore from the superadmin dashboard. Compose mounts a
    # persistent volume at /data/backups; local development uses /tmp.
    BACKUP_DIR: str = "/tmp/nomax/backups"
    BACKUP_MAX_UPLOAD_MB: int = 512
    BACKUP_TIMEOUT_SECONDS: int = 600
    # Manual and automatic dumps are gzipped and copied to the private Arvan
    # bucket. An empty BACKUP_S3_BUCKET reuses S3_BUCKET_PRIVATE.
    BACKUP_S3_BUCKET: str = ""
    BACKUP_S3_PREFIX: str = "database-backups"
    BACKUP_KEEP_REMOTE: int = 30
    BACKUP_DAILY_ENABLED: bool = True
    BACKUP_DAILY_HOUR: int = 3
    BACKUP_DAILY_MINUTE: int = 0
    BACKUP_TIMEZONE: str = "Asia/Tehran"

    # Master switch for the wizard's category suggestions. It is independent of
    # Laya: the Persian rules and the local embedding layer still answer when
    # Laya is off.
    SUGGESTIONS_ENABLED: bool = True

    # Optional Laya System-1 sidecar. The API never imports torch; it only
    # talks HTTP to a separately deployed `laya-serve` process. Turning it off
    # leaves the rules and embedding layers in charge.
    LAYA_ENABLED: bool = False
    LAYA_BASE_URL: str = "http://127.0.0.1:8000"
    LAYA_API_KEY: str = ""
    LAYA_MODEL: str = "multilingual"
    # Keep the deterministic Persian alias layer on by default. Turn it off
    # when measuring raw Laya accuracy for a pilot/ABA test.
    LAYA_RULES_ENABLED: bool = True
    LAYA_TIMEOUT_SECONDS: float = 8.0
    LAYA_MIN_CATEGORY_CONFIDENCE: float = 0.55
    LAYA_MIN_CATEGORY_MARGIN: float = 0.08
    LAYA_MIN_SUBCATEGORY_CONFIDENCE: float = 0.40
    LAYA_HIGH_CONFIDENCE: float = 0.80
    LAYA_MEDIUM_CONFIDENCE: float = 0.55
    LAYA_MAX_SUGGESTIONS: int = 3

    # Local static-embedding kNN over the taxonomy (no torch, no network). It is
    # the third opinion after the Persian alias layer: measured precision is
    # around 90%, so it only fills rule misses and never auto-selects.
    EMBEDDINGS_ENABLED: bool = True
    EMBEDDINGS_MODEL: str = "minishlab/blink-multilingual-64M-int8"
    # Empty means the Hugging Face default cache.
    EMBEDDINGS_CACHE_DIR: str = ""
    # Cosine similarity gate, calibrated on production titles.
    EMBEDDINGS_MIN_SIMILARITY: float = 0.52

    # Address geocoding used by the map picker. Nominatim is the default
    # because it needs no key; set GEOCODER_URL to switch providers.
    GEOCODER_URL: str = "https://nominatim.openstreetmap.org"
    GEOCODER_USER_AGENT: str = "NOMAX/1.0 (+https://nomax.ir)"
    GEOCODER_TIMEOUT_SECONDS: float = 8.0
    GEOCODER_COUNTRY_CODES: str = "ir"
    # Restrict searches to Behbahan (left,top,right,bottom in WGS84).
    GEOCODER_VIEWBOX: str = "50.18,30.65,50.30,30.54"
    GEOCODER_BOUNDED: bool = True

    # External news crawler (news module): polls an aggregator feed and drafts
    # unpublished news posts for admin review when a title mentions the keyword.
    NEWS_CRAWLER_ENABLED: bool = True
    NEWS_CRAWLER_FEED_URL: str = "https://www.khabarkhan.site/api/news/latest?limit=100"
    # `{id}` is replaced with the feed item id.
    NEWS_CRAWLER_DETAIL_URL: str = "https://www.khabarkhan.site/api/news/{id}"
    # Default keywords (comma separated); editable in the dashboard.
    NEWS_CRAWLER_KEYWORD: str = "بهبهان"
    NEWS_CRAWLER_INTERVAL_MINUTES: int = 10
    # Cap drafts per run so a burst of matches cannot flood the review queue.
    NEWS_CRAWLER_MAX_POSTS: int = 10
    NEWS_CRAWLER_TIMEOUT_SECONDS: float = 20.0

    @field_validator("LAYA_BASE_URL")
    @classmethod
    def _normalize_laya_url(cls, value: str) -> str:
        value = (value or "").strip().rstrip("/")
        if value and not value.startswith(("http://", "https://")):
            value = f"http://{value}"
        return value

    @field_validator(
        "LAYA_MIN_CATEGORY_CONFIDENCE",
        "LAYA_MIN_CATEGORY_MARGIN",
        "LAYA_MIN_SUBCATEGORY_CONFIDENCE",
        "LAYA_HIGH_CONFIDENCE",
        "LAYA_MEDIUM_CONFIDENCE",
        "EMBEDDINGS_MIN_SIMILARITY",
    )
    @classmethod
    def _validate_laya_confidence(cls, value: float) -> float:
        if not 0.0 <= value <= 1.0:
            raise ValueError("LAYA confidence thresholds must be between 0 and 1")
        return value

    @field_validator("LAYA_MAX_SUGGESTIONS", "LAYA_TIMEOUT_SECONDS")
    @classmethod
    def _validate_laya_positive(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("LAYA limits must be positive")
        return value

    @field_validator("S3_ENDPOINT_URL", "S3_PUBLIC_URL")
    @classmethod
    def _normalize_s3_url(cls, value: str) -> str:
        value = (value or "").strip().rstrip("/")
        if value and not value.startswith(("http://", "https://")):
            value = f"https://{value}"
        return value

    @field_validator("MAX_BUSINESS_IMAGES")
    @classmethod
    def _validate_max_business_images(cls, value: int) -> int:
        if value < 1:
            raise ValueError("MAX_BUSINESS_IMAGES must be at least 1")
        return value

    @field_validator("BACKUP_MAX_UPLOAD_MB", "BACKUP_TIMEOUT_SECONDS", "BACKUP_KEEP_REMOTE")
    @classmethod
    def _validate_backup_limits(cls, value: int) -> int:
        if value < 1:
            raise ValueError("BACKUP values must be at least 1")
        return value

    @field_validator("BACKUP_DAILY_HOUR")
    @classmethod
    def _validate_backup_hour(cls, value: int) -> int:
        if not 0 <= value <= 23:
            raise ValueError("BACKUP_DAILY_HOUR must be between 0 and 23")
        return value

    @field_validator("BACKUP_DAILY_MINUTE")
    @classmethod
    def _validate_backup_minute(cls, value: int) -> int:
        if not 0 <= value <= 59:
            raise ValueError("BACKUP_DAILY_MINUTE must be between 0 and 59")
        return value

    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "http://127.0.0.1:5175",
    ]


settings = Settings()
