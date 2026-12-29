# AUDIT REPORT — Original `timeseries_stock_forecasting` Baseline

Repository audited: `https://github.com/La0310/timeseries_stock_forecasting` (commit `e977278`).
Preserved unmodified in `../original_baseline/`. All findings below are derived from
reading the actual source files and from executing the baseline on its shipped dataset
(see `BASELINE_RESULTS.md`).

## 1. Licensing and redistribution (blocking for commercial integration)

- **No LICENSE / COPYING / NOTICE file exists anywhere in the repository** (verified across
  all tracked files and the checkout). GitHub public visibility does **not** grant
  commercial reuse or redistribution rights.
- Baseline source is therefore treated as **restricted for redistribution**. It is kept
  only in `../original_baseline/` for analysis and benchmarking. **Zero lines of baseline
  source were copied** into `storeos_inventory_forecasting/`; the improved engine is an
  independent original implementation.
- Third-party runtime dependencies declared in `stock-management/requirements.txt`:
  `fastapi`, `uvicorn[standard]`, `numpy`, `pandas`, `python-multipart`, `scipy`,
  `sqlalchemy`, `lightgbm`, `statsmodels`, `faker`, `scikit-learn`. Most are permissive
  (MIT/BSD/Apache-2.0/PSF), but `faker` is MIT and `lightgbm` is MIT; full version and
  licence notes are in `LICENSE_AND_DEPENDENCY_AUDIT.md`. The absence of the *project's own*
  licence is the primary issue.
- **Unsafe deserialisation:** `backend/services/forecast_engine.py:291-302` unpickles
  fitted models from the SQLite `model_cache` table (`pickle.loads(row.model_blob)`).
  Untrusted or tampered DB contents can execute arbitrary code.

## 2. Demand classification (`backend/services/demand_classifier.py`)

| # | Severity | Finding | Evidence |
|---|---|---|---|
| C1 | Medium | Threshold boundary inconsistency: rules use `adi < 1.32` and `cv_squared < 0.49` (`lines 89-96`), while the standard Syntetos–Boylan sectors use `<=` on the low side. Exact boundary values fall into the high sector, contradicting the documented table. Worse, values are rounded to 2 dp **before** comparison (`lines 80-85`), so a true ADI of 1.324 becomes 1.32 and is misclassified. | `demand_classifier.py:80-96` |
| C2 | Medium | `adi = n_periods / len(non_zero)` counts the full history including leading/trailing zero-stock and out-of-stock periods, conflating "no demand" with "no recorded sales because stock was zero". This biases ADI upward and pushes SKUs into Intermittent/Lumpy. | `demand_classifier.py:55,80` |
| C3 | Medium | `cv_squared` is computed with `ddof=1` on non-zero sizes; for a single non-zero observation it is silently set to `0.0` → "Smooth". A one-sale product is labelled Smooth with high confidence. | `demand_classifier.py:81-85` |
| C4 | Low | Seasonality uses raw `autocorrelation` with `n < 3*lag` guard (`lines 11-23`), which is reasonable, but the denominator uses `n` rather than `n-lag` (biased toward zero), ignores statistical significance, and does not handle trending series. Quarterly ACF requires 273 days of history, so most 1-year SKUs cannot be assessed for quarterly seasonality. | `demand_classifier.py:11-35` |
| C5 | Low | `daily_sales_std` includes all zero days (documented intentional), then is reused as the safety-stock demand variance input. For intermittent/lumpy demand the i.i.d. Gaussian `sqrt(L)` assumption is not valid. | `demand_classifier.py:61-63`, `inventory_recommender.py:100` |

## 3. Forecast models (`backend/services/forecast_engine.py`)

| # | Severity | Finding | Evidence |
|---|---|---|---|
| M1 | **High** | **Misleading model name**: `"Chronos-2"` (`lines 438-442`) is only a recency-weighted 7-day moving average, not the Chronos-2 foundation model. The README/router presents it as a "seventh candidate"/foundation model in roadmap language; benchmark claims would be misleading. | `forecast_engine.py:14-15,438-442`, `model_router.py:41` |
| M2 | **High** | **Severe selection overfitting**: `run_backtest` (`lines 488-515`) loops over windows `[14, 28, 56, n]` and returns the WAPE of the **first** window whose 14-day `actual.sum() > 0` — in practice almost always a **14-day validation window**. A 14-day sample with ~5-20 nonzero days cannot reliably rank six models; the winner is noise. Empirical proof: SBA wins 17/30 SKUs on this 14-day score but has mean holdout WAPE **2.168** and bias **−1.073** (see `BASELINE_RESULTS.md`). | `forecast_engine.py:331,488-515` |
| M3 | **High** | **WAPE-only selection with unbounded score**: `ModelRouter.route` maps `score = max(0, (1 - WAPE) * 100)` (`model_router.py:107`). Any model with WAPE ≥ 1.0 gets score 0, creating mass ties resolved purely by simplicity rank, not accuracy. No MAE, RMSE, bias, MASE or minimum validation-sample requirements are used. | `model_router.py:103-127` |
| M4 | Medium | **Broken tie-break detection**: `was_tiebroken` (`model_router.py:135-144`) is set when `best_score` is within 1 pt of runner-up AND `best_model` is simpler. Because sorting already prefers simpler models on equal scores, this flags a *genuine accuracy win* as a tie-break whenever the more accurate model happens to be simpler. | `model_router.py:124-144` |
| M5 | Medium | **Fixed, untuned smoothing parameters**: ETS Holt fallback uses `alpha=0.3, beta=0.1`; TSB and SBA hard-code `alpha=beta=0.2` (`lines 333-338`). No per-SKU parameter optimisation or regularisation. | `forecast_engine.py:333-338,447-477` |
| M6 | Medium | **Quantile calibration is wrong by construction**: `P10/P90 = P50 ± 1.65 * daily_std * sqrt(step+1)` (`line 540`). An 80% central interval requires z≈1.2816, not 1.645 (which corresponds to a 90% central / 95% one-sided interval). The band uses *demand* standard deviation rather than *forecast-error* standard deviation, assumes independent Gaussian errors with a `sqrt(step+1)` factor, never checks empirical coverage, never clips the upper bound, and ignores model-specific/series-specific residual distributions. Empirically the P10–P90 coverage on the held-out 28 days is **99.8%** with mean width **38.1 units** — grossly over-wide. | `forecast_engine.py:521-543`, `BASELINE_RESULTS.md` |
| M7 | Medium | **Cache key is not tenant-scoped**: `_cache_key(sku_id, model, history_hash)` (`line 287-288`) omits merchant/shop. Two merchants using the same `sku_id` share cached fitted models. Combined with pickle deserialisation this is both an isolation and a security defect. | `forecast_engine.py:282-302`, `db/models.py:99-107` |
| M8 | Medium | **Silent exception swallowing**: `_fit_lightgbm` catches `(OSError, Exception)` and returns `None` (`line 117`); cache load/save catch bare `Exception` and `pass` (`lines 301,322`). Failures are invisible in logs. | `forecast_engine.py:114-118,291-323` |
| M9 | Low | **Arbitrary calendar proxies**: `t % 7` day-of-week phase and `(t // 30) % 12` month proxy are relative to the start of the series, not real calendar dates. Without timestamps, weekend/holiday alignment cannot be learned correctly. | `forecast_engine.py:88-94,137-138` |
| M10 | Low | **ETS input distortion**: `y = np.maximum(sales, 0.01)` (`line 215`) silently modifies zero-demand history before fitting. | `forecast_engine.py:208-235` |

### Walk-forward leakage assessment

`run_backtest` passes `pd.Series(sales[:eval_start + i])` with `horizon_days=1` and
`use_cache=False` (`lines 504-512`). The truncated prefix excludes the evaluation point,
so **one-step-ahead predictions are strictly leak-free**. However:
- The evaluation is one-step-ahead, whereas production forecasts are **28-day multi-step**;
  backtest accuracy therefore does not measure the actual task (multi-step error accumulation).
- Model order selection inside SARIMAX uses AIC on the training prefix only (acceptable),
  but the *tournament* winner is chosen from a 14-day window, which is statistically unsound.
- No holdout protocol separates "selection" from "evaluation" in the repository's tests,
  so reported scores cannot be taken as out-of-sample performance of the routing system.

## 4. Inventory replenishment (`backend/services/inventory_recommender.py`)

| # | Severity | Finding | Evidence |
|---|---|---|---|
| R1 | **High** | **Arbitrary order quantity**: `unrounded_order = ceil((total_horizon_demand + safety_stock) - IP)` when `IP <= ROP` (`lines 104-110`). This orders 28 days of demand plus safety stock whenever IP merely crosses the lead-time reorder point — an order-up-to for a 28-day review period that is never declared as a policy parameter. Baseline example: `SKU-0101` receives `recommended_order = 324` units for ~12 units/day demand. This is not an EOQ, min/max, or newsvendor quantity. | `inventory_recommender.py:103-118`, `BASELINE_RESULTS.md` |
| R2 | **High** | **No distinction between inventory buckets**: `IP = current_stock + on_order_stock` (`line 94`). Reserved stock, backorders, incoming vs. open POs, and available-to-promise are all absent. `current_stock` is read from the **first** row of the CSV for that SKU in `forecast_router.py:47` and the **last** row in `purchase_order_router.py:68` — two endpoints disagree on the inventory value. | `inventory_recommender.py:94`, `api/forecast_router.py:47`, `api/purchase_order_router.py:68` |
| R3 | Medium | **Safety stock ignores lead-time variability and forecast-error variance**: `ceil(Z * daily_sales_std * sqrt(L))` (`line 100`) assumes i.i.d. demand, deterministic lead time, and zero forecast-error contribution. It also applies category Z-scores (1.65/1.96/2.33) without validating service-level attainment. | `inventory_recommender.py:16-23,99-101` |
| R4 | Medium | **No MOQ, case-pack vs. order-multiple distinction, stockout/overstock risk, or explainability**: only a single `pack_size` rounding exists; no reason string or breakdown is returned. | `inventory_recommender.py:113-136` |
| R5 | Medium | **Status thresholds are uncalibrated magic numbers**: `LOW_THRESHOLD_BY_CATEGORY` is hardcoded to 1.2 for every category (with fallback 1.5), yet comments say "calibrated from M5". | `inventory_recommender.py:25-32` |

## 5. API, database and tenant architecture

| # | Severity | Finding | Evidence |
|---|---|---|---|
| A1 | **High** | **No multi-tenancy**: no `merchant_id`, `shop_id`, authentication, or tenant scoping anywhere. `purchase_orders` keys only on `sku_id`; `model_cache` keys on `sku_id|model|hash`; sales come from one global CSV. A StoreOS Shopify deployment would leak data across merchants or collide SKUs. | `db/models.py:54-107`, `api/*.py` |
| A2 | **High** | **Hardwired Walmart/M5-style demo CSV**: `_DATA_PATH` points to `backend/data/demo_inventory.csv` and `_get_sku_meta` reads Walmart-style columns (`Product ID`, `Units Sold`, `Current Stock`, `Pack Size`, `Lead Time Days`). No standardised input schema, no timestamp column (only `Date`), no Shopify adapter. | `api/forecast_router.py:28-63`, `data/demo_inventory.csv` |
| A3 | Medium | **CORS allows all origins** (`allow_origins=["*"]`) with no authentication — unsafe for an API that would expose merchant inventory and POs. | `backend/main.py:45-51` |
| A4 | Medium | **No health-check endpoint, structured logging, request validation beyond `sku_id`/`horizon_days`, or error contract** for forecasting failures. | `backend/main.py`, `api/forecast_router.py` |
| A5 | Low | `PurchaseOrderService` class is a deprecated compatibility shim over module functions (`purchase_order_service.py:255-266`) while `scripts/validate.py` still calls removed methods `reset()` and `record_purchase_order()` — broken test code. | `purchase_order_service.py:255-266`, `scripts/validate.py:158,194` |

## 6. Data preprocessing and missing values

- No missing-date reindexing: if a day is absent from the CSV, it is silently dropped, shifting day-of-week and seasonal phases.
- No duplicate-event handling or timezone-aware timestamp normalisation; `Date` is parsed as naive timestamps.
- No handling of negative adjustments (returns, damage write-offs) or censored demand during out-of-stock periods.
- `m5_pipeline.py` sets `Current Stock` as a deterministic linear decay unrelated to simulated sales, so replenishment recommendations are not grounded in a consistent inventory ledger.
- Price/Discount/Holiday/Weather columns are constant (zero variance), acknowledged in `scenario_engine.py`; the what-if price elasticity is a literature assumption, not fitted.

## 7. Performance bottlenecks

- `run_backtest` refits LightGBM, SARIMAX (grid of 3 orders), and ETS on every one of 14 one-day origins for each SKU and each model, for every API request that misses cache: 6 × 14 = 84 model fits per SKU.
- Measured on the shipped 30-SKU dataset: **751.3 s total / 25.0 s per SKU** (mean), peak traced Python memory 14.1 MB (excluding native LightGBM/statsmodels allocations). README claims "1 to 2 minutes" for first load, which is optimistic even for 12 SKUs (~300 s measured).
- `forecast_router.py` caches the entire CSV globally at import time and filters it with full scans per request; at Shopify catalogue scale (thousands of SKUs) this is O(SKU × rows) and will not scale.

## 8. Test coverage and broken tests

- Only two scripts exist under `tests/` and `stock-management/tests/`; neither is a pytest test suite.
- `tests/test_classifier.py`: fails with `ModuleNotFoundError: No module named 'services'` when run as documented, and `FileNotFoundError: 'data/demo_inventory.csv'` even with `PYTHONPATH` set — its directory was moved without updating relative paths.
- `scripts/validate.py`: fails with `ModuleNotFoundError: No module named 'backend'` when run as documented, and `FileNotFoundError: .../scripts/backend/data/demo_inventory.csv` with `PYTHONPATH` set. Furthermore it calls `PurchaseOrderService.reset()` and `record_purchase_order()`, which no longer exist in the refactored service.
- Zero automated tests exist for `forecast_engine`, `model_router`, `inventory_recommender`, `purchase_order_service`, `scenario_engine`, or API endpoints.

## 9. Summary of priorities for the improved engine

1. Independent, original, licence-clean implementation; no copying or pickle caches; tenant-scoped storage.
2. Standardised Shopify-compatible input schema with validation, timezone-aware timestamps, duplicate handling, and multi-merchant isolation.
3. Rolling-origin multi-step backtesting with strict train/eval separation, minimum history and minimum evaluation-sample guards, and metrics MAE/RMSE/WAPE/bias/MASE.
4. Probabilistic forecasting via calibrated/conformal prediction intervals with measured P10–P90 coverage (target ≈80%, not 99.8%).
5. Defensible demand classification (computed on uncensored demand where available, guarded for small samples).
6. Explainable replenishment with inventory buckets, lead-time demand + error-based safety stock, configurable service level, MOQ and case pack, and explicit order-up-to policy.
7. Comprehensive unit, integration, edge-case, and performance/scaling tests plus reproducible benchmarks.
