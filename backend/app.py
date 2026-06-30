from __future__ import annotations

import os
import math
import tempfile
import importlib.util
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from flask import Flask, jsonify, request, send_from_directory


ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
os.environ.setdefault("DISABLE_MODEL_SOURCE_CHECK", "True")

app = Flask(__name__, static_folder=None)
_OCR_ENGINE = None


def _read_image_from_request() -> tuple[np.ndarray, str]:
    upload = request.files.get("image")
    if upload is None:
        raise ValueError("Missing image file field named 'image'.")

    data = np.frombuffer(upload.read(), dtype=np.uint8)
    bgr = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Unable to decode image. Please upload PNG or JPEG.")
    return bgr, upload.filename or "image"


def _component_confidence(
    area: float,
    fill: float,
    ratio: float,
    color_ratio: float,
    dark_ratio: float,
) -> float:
    compact = max(0.0, 1.0 - abs(math.log(max(ratio, 0.01))))
    area_score = min(1.0, area / 260.0) if area < 650 else min(1.0, area / 900.0)
    fill_score = min(1.0, max(0.0, (fill - 0.25) / 0.45))
    color_score = min(1.0, color_ratio / 0.26)
    text_penalty = min(0.28, dark_ratio * 0.5)
    score = 0.22 + 0.22 * compact + 0.2 * area_score + 0.2 * fill_score + 0.18 * color_score
    return round(max(0.05, min(0.99, score - text_penalty)), 3)


def _dedupe(points: list[dict[str, Any]], min_distance: float = 12.0) -> list[dict[str, Any]]:
    ordered = sorted(points, key=lambda p: (-p["confidence"], p["y"], p["x"]))
    kept: list[dict[str, Any]] = []
    for point in ordered:
        too_close = False
        for other in kept:
            if math.hypot(point["x"] - other["x"], point["y"] - other["y"]) < min_distance:
                too_close = True
                break
        if not too_close:
            kept.append(point)
    return sorted(kept, key=lambda p: (p["y"], p["x"]))


def detect_white_station_centers(bgr: np.ndarray, settings: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    settings = settings or {}
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    height, width = gray.shape

    white_threshold = int(settings.get("whiteThreshold", 244))
    color_sat = int(settings.get("colorSaturation", 45))
    color_value = int(settings.get("colorValue", 70))
    min_area = int(settings.get("minArea", 50))
    max_area = int(settings.get("maxArea", 2600))
    max_size = int(settings.get("maxSize", 88))
    min_color_ratio = float(settings.get("minColorRatio", 0.025))

    white = ((gray > white_threshold) & (hsv[:, :, 1] < 28)).astype("uint8")
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(white, 8)
    points: list[dict[str, Any]] = []

    color_pixels = (hsv[:, :, 1] > color_sat) & (hsv[:, :, 2] > color_value) & (gray < 248)

    for label in range(1, count):
        x, y, w, h, area = stats[label]
        if x <= 0 or y <= 0 or x + w >= width - 1 or y + h >= height - 1:
            continue
        if area < min_area or area > max_area:
            continue
        if w < 6 or h < 6 or w > max_size or h > max_size:
            continue

        ratio = w / max(h, 1)
        if ratio < 0.42 or ratio > 2.35:
            continue

        fill = area / max(w * h, 1)
        if fill < 0.24:
            continue

        cx, cy = centroids[label]
        pad = max(8, int(max(w, h) * 0.45))
        x0 = max(0, x - pad)
        y0 = max(0, y - pad)
        x1 = min(width, x + w + pad)
        y1 = min(height, y + h + pad)
        local_color = color_pixels[y0:y1, x0:x1]
        local_gray = gray[y0:y1, x0:x1]
        color_ratio = float(local_color.mean()) if local_color.size else 0.0
        dark_ratio = float((local_gray < 80).mean()) if local_gray.size else 0.0
        if color_ratio < min_color_ratio:
            continue

        radius = float(round(max(w, h) / 2, 2))
        kind = "transfer" if area > 560 or max(w, h) > 32 else "station"
        confidence = _component_confidence(float(area), float(fill), float(ratio), color_ratio, dark_ratio)
        points.append(
            {
                "x": round(float(cx), 2),
                "y": round(float(cy), 2),
                "radius": radius,
                "kind": kind,
                "confidence": confidence,
                "source": "white-component",
                "bbox": [int(x), int(y), int(w), int(h)],
            }
        )

    return _dedupe(points)


def _solid_component_confidence(area: float, fill: float, ratio: float, white_ratio: float, dark_ratio: float) -> float:
    compact = max(0.0, 1.0 - abs(math.log(max(ratio, 0.01))))
    area_score = min(1.0, area / 360.0)
    fill_score = min(1.0, max(0.0, (fill - 0.35) / 0.45))
    text_penalty = min(0.35, white_ratio * 0.85 + dark_ratio * 0.35)
    score = 0.18 + 0.28 * compact + 0.24 * area_score + 0.3 * fill_score
    return round(max(0.05, min(0.98, score - text_penalty)), 3)


def detect_solid_station_centers(bgr: np.ndarray, settings: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    settings = settings or {}
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    height, width = gray.shape

    min_radius = float(settings.get("solidMinRadius", 7.5))
    max_radius = float(settings.get("solidMaxRadius", 28.0))
    peak_kernel_size = int(settings.get("solidPeakKernel", 15))
    max_neighborhood_ratio = float(settings.get("solidMaxNeighborhoodRatio", 0.26))
    if peak_kernel_size % 2 == 0:
        peak_kernel_size += 1

    color_mask = ((hsv[:, :, 1] > 58) & (hsv[:, :, 2] > 70) & (gray < 244)).astype("uint8")
    cleaned = cv2.morphologyEx(
        color_mask * 255,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)),
    )
    _, raw_labels, raw_stats, _ = cv2.connectedComponentsWithStats(color_mask * 255, 8)
    distance = cv2.distanceTransform((cleaned > 0).astype("uint8"), cv2.DIST_L2, 5)
    local_max = cv2.dilate(distance, cv2.getStructuringElement(cv2.MORPH_RECT, (peak_kernel_size, peak_kernel_size)))
    ys, xs = np.where((distance >= min_radius) & (distance <= max_radius) & (distance == local_max))
    points: list[dict[str, Any]] = []

    for x_value, y_value in zip(xs, ys):
        x = int(x_value)
        y = int(y_value)
        radius = float(distance[y, x])
        if x <= 0 or y <= 0 or x >= width - 1 or y >= height - 1:
            continue
        neighborhood_radius = 45
        nx0 = max(0, x - neighborhood_radius)
        ny0 = max(0, y - neighborhood_radius)
        nx1 = min(width, x + neighborhood_radius)
        ny1 = min(height, y + neighborhood_radius)
        neighborhood = color_mask[ny0:ny1, nx0:nx1]
        neighborhood_ratio = float(neighborhood.mean()) if neighborhood.size else 0.0
        if neighborhood_ratio > max_neighborhood_ratio:
            continue

        raw_label = int(raw_labels[y, x])
        if raw_label <= 0:
            continue
        raw_x, raw_y, raw_w, raw_h, raw_area = raw_stats[raw_label]
        raw_fill = raw_area / max(raw_w * raw_h, 1)
        if raw_w <= 48 and raw_h <= 48 and raw_fill > 0.62:
            continue

        bbox_radius = max(8, int(round(radius * 1.35)))
        x0 = max(0, x - bbox_radius)
        y0 = max(0, y - bbox_radius)
        x1 = min(width, x + bbox_radius)
        y1 = min(height, y + bbox_radius)
        local_gray = gray[y0:y1, x0:x1]
        local_hsv = hsv[y0:y1, x0:x1]
        local_white_ratio = float(((local_gray > 236) & (local_hsv[:, :, 1] < 80)).mean()) if local_gray.size else 0.0
        if local_white_ratio > 0.6:
            continue

        confidence = round(
            min(0.98, 0.42 + min(radius, 20.0) / 36.0 + max(0.0, max_neighborhood_ratio - neighborhood_ratio) * 0.5),
            3,
        )
        points.append(
            {
                "x": round(float(x), 2),
                "y": round(float(y), 2),
                "radius": round(float(radius), 2),
                "kind": "terminal",
                "confidence": confidence,
                "source": "solid-color-distance",
                "bbox": [int(x0), int(y0), int(x1 - x0), int(y1 - y0)],
                "rawBbox": [int(raw_x), int(raw_y), int(raw_w), int(raw_h)],
            }
        )

    return _dedupe(points, min_distance=max(16.0, min_radius * 2.3))


def _get_ocr_engine() -> Any:
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from paddleocr import PaddleOCR

        _OCR_ENGINE = PaddleOCR(
            text_detection_model_name="PP-OCRv5_mobile_det",
            text_recognition_model_name="PP-OCRv5_mobile_rec",
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            text_det_limit_side_len=1600,
            text_rec_score_thresh=0.0,
        )
    return _OCR_ENGINE


def _to_plain(value: Any) -> Any:
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, dict):
        return {key: _to_plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_plain(item) for item in value]
    return value


def _is_station_like(text: str) -> bool:
    stripped = text.strip()
    if len(stripped) < 2:
        return False
    has_cjk = any("\u4e00" <= char <= "\u9fff" for char in stripped)
    if not has_cjk:
        return False
    if stripped.endswith("线") and len(stripped) <= 4:
        return False
    if (stripped.startswith(("(", "（")) and stripped.endswith((")", "）"))) or stripped.startswith("【"):
        return False
    blocked = ("号线", "Line", "LEGEND", "图例", "温馨提示", "Airport", "Station")
    return not any(token in stripped for token in blocked)


def _normalize_ocr_result(raw_result: Any, min_score: float = 0.45) -> list[dict[str, Any]]:
    text_items: list[dict[str, Any]] = []
    for page in raw_result or []:
        data = getattr(page, "json", None)
        if callable(data):
            data = data()
        if data is None and isinstance(page, dict):
            data = page
        if not isinstance(data, dict):
            continue

        result = data.get("res", data)
        texts = result.get("rec_texts")
        scores = result.get("rec_scores")
        polys = result.get("rec_polys")
        if polys is None:
            polys = result.get("dt_polys")
        boxes = result.get("rec_boxes")

        texts = [] if texts is None else texts
        scores = [] if scores is None else scores
        polys = [] if polys is None else polys
        boxes = [] if boxes is None else boxes

        texts = _to_plain(texts)
        scores = _to_plain(scores)
        polys = _to_plain(polys)
        boxes = _to_plain(boxes)

        for index, text in enumerate(texts):
            text = str(text).strip()
            if not text:
                continue
            score = float(scores[index]) if index < len(scores) else 0.0
            if score < min_score:
                continue

            poly = polys[index] if index < len(polys) else None
            box = boxes[index] if index < len(boxes) else None
            if poly:
                xs = [float(point[0]) for point in poly]
                ys = [float(point[1]) for point in poly]
                bbox = [min(xs), min(ys), max(xs), max(ys)]
                center = [sum(xs) / len(xs), sum(ys) / len(ys)]
            elif box and len(box) >= 4:
                x0, y0, x1, y1 = [float(value) for value in box[:4]]
                bbox = [x0, y0, x1, y1]
                center = [(x0 + x1) / 2, (y0 + y1) / 2]
                poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
            else:
                continue

            text_items.append(
                {
                    "id": len(text_items) + 1,
                    "text": text,
                    "score": round(score, 4),
                    "box": [round(value, 2) for value in bbox],
                    "center": [round(center[0], 2), round(center[1], 2)],
                    "poly": [[round(float(x), 2), round(float(y), 2)] for x, y in poly],
                    "stationLike": _is_station_like(text),
                }
            )
    return text_items


def run_paddle_ocr(bgr: np.ndarray, settings: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    settings = settings or {}
    min_score = float(settings.get("minScore", 0.45))
    ocr = _get_ocr_engine()
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as temp:
        temp_path = temp.name
    try:
        cv2.imwrite(temp_path, bgr)
        raw_result = ocr.predict(temp_path)
        return _normalize_ocr_result(raw_result, min_score=min_score)
    finally:
        try:
            os.unlink(temp_path)
        except OSError:
            pass


@app.get("/api/health")
def health() -> Any:
    ocr_available = importlib.util.find_spec("paddleocr") is not None
    return jsonify({"ok": True, "opencv": cv2.__version__, "paddleocr": ocr_available})


@app.post("/api/detect")
def detect() -> Any:
    try:
        bgr, filename = _read_image_from_request()
        settings = request.form.get("settings")
        parsed_settings: dict[str, Any] = {}
        if settings:
            import json

            parsed_settings = json.loads(settings)

        white_points = detect_white_station_centers(bgr, parsed_settings)
        solid_points = detect_solid_station_centers(bgr, parsed_settings)
        points = _dedupe([*white_points, *solid_points], min_distance=14.0)
        height, width = bgr.shape[:2]
        stations = []
        for index, point in enumerate(points, start=1):
            x = int(round(point["x"]))
            y = int(round(point["y"]))
            stations.append(
                {
                    "Id": index,
                    "Name": "",
                    "Code": "",
                    "MapX": x + 56,
                    "MapY": y - 32,
                    "ShowX": x,
                    "ShowY": y,
                    "_meta": point,
                }
            )

        return jsonify(
            {
                "filename": filename,
                "width": int(width),
                "height": int(height),
                "count": len(stations),
                "stations": stations,
                "diagnostics": {
                    "detector": "white station center + solid terminal connected-components",
                    "whitePoints": len(white_points),
                    "solidPoints": len(solid_points),
                    "note": "普通白心站点与线路起终点实心圆会合并识别；线路图标和少量图例点仍可能需要手动删除。",
                },
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.post("/api/ocr")
def ocr() -> Any:
    try:
        bgr, filename = _read_image_from_request()
        settings = request.form.get("settings")
        parsed_settings: dict[str, Any] = {}
        if settings:
            import json

            parsed_settings = json.loads(settings)
        items = run_paddle_ocr(bgr, parsed_settings)
        height, width = bgr.shape[:2]
        return jsonify(
            {
                "available": True,
                "filename": filename,
                "width": int(width),
                "height": int(height),
                "count": len(items),
                "texts": items,
                "diagnostics": {
                    "engine": "PaddleOCR PP-OCRv5 mobile",
                    "note": "首次运行会下载并缓存本地 OCR 模型；识别结果保留全部文字，并用 stationLike 标记可疑站名。",
                },
            }
        )
    except Exception as exc:
        return jsonify({"available": False, "error": str(exc)}), 400


@app.get("/")
def root() -> Any:
    if DIST.exists():
        return send_from_directory(DIST, "index.html")
    return jsonify({"ok": True, "message": "Backend is running. Start the Vite frontend with npm run frontend."})


@app.get("/<path:path>")
def static_proxy(path: str) -> Any:
    if DIST.exists() and (DIST / path).exists():
        return send_from_directory(DIST, path)
    if DIST.exists():
        return send_from_directory(DIST, "index.html")
    return jsonify({"error": "Frontend build not found."}), 404


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5057"))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host=host, port=port, debug=debug)
