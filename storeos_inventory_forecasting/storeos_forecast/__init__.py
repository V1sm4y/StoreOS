"""StoreOS independent inventory forecasting engine."""

__version__ = "1.0.0"

from .config import EngineConfig
from .service import ForecastService

__all__ = ["EngineConfig", "ForecastService", "__version__"]
