"""Model quality tracking (TRACK.1).

log_event() writes GenerationEvent rows from the generation/accept/refine
endpoints — it opens its own short-lived DB session and NEVER raises, so a
stats failure can never break a generation.

get_model_insights() aggregates events per (model, task_type); best_for()
returns which model currently earns the "best for text→3D / image→3D" badge
shown in the model picker.  A model needs at least _MIN_SAMPLES generations
for a task before it can win a badge; score = acceptance rate with a success
rate bonus, minus a refine-rate penalty (a refine right after generation is a
"not quite right" signal).
"""
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

_MIN_SAMPLES = 10
_BEST_FOR_CACHE_TTL_S = 300.0
_best_for_cache: Dict[str, Any] = {"at": None, "value": {}}


def log_event(
    event_type: str,
    *,
    user_id: Optional[str] = None,
    session_id: Optional[str] = None,
    task_type: Optional[str] = None,
    model_requested: Optional[str] = None,
    model_served: Optional[str] = None,
    success: Optional[bool] = None,
    detail: Optional[str] = None,
) -> None:
    """Persist one event. Best-effort: swallows every error."""
    try:
        from app.core.database import SessionLocal
        from app.models.generation_event import GenerationEvent

        db = SessionLocal()
        try:
            db.add(GenerationEvent(
                user_id=user_id,
                session_id=session_id,
                event_type=event_type,
                task_type=task_type,
                model_requested=model_requested,
                model_served=model_served,
                success=success,
                detail=(detail or "")[:1000] or None,
            ))
            db.commit()
        finally:
            db.close()
    except Exception as e:
        logger.warning("model_stats: failed to log %s event: %s", event_type, e)


def served_model_estimate(
    requested: Optional[str], has_image: bool, allow_paid: bool = True
) -> Optional[str]:
    """Which model actually serves a request — mirrors model_router's
    passthrough guards (an image request on a text-only model, or customer
    files on a free endpoint, is served by the default model instead).
    Non-paying users route through the free chain, so estimate its head.
    Keep in sync with route_chat's passthrough branch and _route_free_only."""
    try:
        if not requested:
            return None
        from app.ai.multi_model_client import AVAILABLE_MODELS, get_default_model

        if not allow_paid:
            from app.ai.model_router import _CHAINS, _resolve_slug_to_key

            cfg = AVAILABLE_MODELS.get(requested)
            if cfg and cfg.cost_tier == "free":
                return requested
            chain = _CHAINS.get("vision" if has_image else "code_gen", [])
            for slug in chain:
                key = _resolve_slug_to_key(slug)
                if key and AVAILABLE_MODELS[key].cost_tier == "free":
                    return key
            return requested

        cfg = AVAILABLE_MODELS.get(requested)
        if cfg and has_image and (not cfg.supports_vision or cfg.cost_tier == "free"):
            return get_default_model()
        return requested
    except Exception:
        return requested


def get_model_insights(db) -> List[Dict[str, Any]]:
    """Aggregate stats per (model, task_type).

    Generation rows group by their served model (falls back to requested);
    accept/refine rows carry the model the user had selected.
    """
    from sqlalchemy import case, func as sqlfunc
    from app.models.generation_event import GenerationEvent as GE

    model_col = sqlfunc.coalesce(GE.model_served, GE.model_requested).label("model")

    gen_rows = (
        db.query(
            model_col,
            GE.task_type,
            sqlfunc.count().label("n_generations"),
            sqlfunc.sum(case((GE.success.is_(True), 1), else_=0)).label("n_success"),
        )
        .filter(GE.event_type == "generate", GE.task_type.isnot(None))
        .group_by(model_col, GE.task_type)
        .all()
    )

    feedback_rows = (
        db.query(
            model_col,
            GE.event_type,
            sqlfunc.count().label("n"),
        )
        .filter(GE.event_type.in_(["accept", "refine"]))
        .group_by(model_col, GE.event_type)
        .all()
    )
    accepts: Dict[str, int] = {}
    refines: Dict[str, int] = {}
    for model, event_type, n in feedback_rows:
        (accepts if event_type == "accept" else refines)[model] = n

    insights: List[Dict[str, Any]] = []
    for model, task_type, n_gen, n_success in gen_rows:
        if not model:
            continue
        n_gen = int(n_gen or 0)
        n_success = int(n_success or 0)
        # accept/refine are per-model (not per-task): attribute proportionally
        # to this task's share of the model's generations.
        model_total = sum(int(g[2]) for g in gen_rows if g[0] == model) or 1
        share = n_gen / model_total
        n_accept = accepts.get(model, 0) * share
        n_refine = refines.get(model, 0) * share
        insights.append({
            "model": model,
            "task_type": task_type,
            "n_generations": n_gen,
            "success_rate": round(n_success / n_gen, 3) if n_gen else None,
            "acceptance_rate": round(n_accept / n_gen, 3) if n_gen else None,
            "refine_rate": round(n_refine / n_gen, 3) if n_gen else None,
            "score": round(_score(n_gen, n_success, n_accept, n_refine), 3),
        })
    insights.sort(key=lambda r: (r["task_type"] or "", -r["score"]))
    return insights


def _score(n_gen: int, n_success: float, n_accept: float, n_refine: float) -> float:
    if n_gen <= 0:
        return 0.0
    return (
        (n_accept / n_gen)
        + 0.25 * (n_success / n_gen)
        - 0.15 * min(n_refine / n_gen, 2.0)
    )


def compute_best_for(insights: List[Dict[str, Any]]) -> Dict[str, str]:
    """{'text_to_3d': model_key, 'image_to_3d': model_key} — winners with
    enough samples; a task with no qualifying model is omitted."""
    best: Dict[str, str] = {}
    for row in insights:
        task = row["task_type"]
        if task not in ("text_to_3d", "image_to_3d"):
            continue
        if row["n_generations"] < _MIN_SAMPLES:
            continue
        if task not in best:
            best[task] = row["model"]  # insights are sorted by score desc per task
    return best


def best_for(db) -> Dict[str, str]:
    """Cached compute_best_for(get_model_insights(db))."""
    now = datetime.now(timezone.utc)
    at = _best_for_cache["at"]
    if at is not None and (now - at).total_seconds() < _BEST_FOR_CACHE_TTL_S:
        return _best_for_cache["value"]
    try:
        value = compute_best_for(get_model_insights(db))
    except Exception as e:
        logger.warning("model_stats: best_for failed: %s", e)
        value = _best_for_cache["value"] or {}
    _best_for_cache["at"] = now
    _best_for_cache["value"] = value
    return value
