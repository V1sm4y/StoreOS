from __future__ import annotations


class StoreOSForecastError(Exception):
    status_code = 500


class ValidationError(StoreOSForecastError):
    status_code = 422


class TenantIsolationError(StoreOSForecastError):
    status_code = 403


class InsufficientHistoryError(StoreOSForecastError):
    status_code = 422


class NotFoundError(StoreOSForecastError):
    status_code = 404


class DuplicateEventError(StoreOSForecastError):
    status_code = 409
