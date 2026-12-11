# -*- coding: utf-8 -*-
"""====================================================================
 PrintGuard Pro · Ingest Server — 本地接收服务
--------------------------------------------------------------------
 职责（纯标准库，零第三方依赖）：
   1. 静态托管工作台页面（替代裸 python -m http.server）
   2. POST /api/ingest          接收 Illustrator 插件(CEP 面板)推送的草稿
   3. ingest_drop/ 目录监视      接收 host.jsx 脚本(ExtendScript 无 HTTP 客户端)落盘的草稿
   4. GET  /api/drafts|/api/draft/<id>  供工作台前端消费
   5. GET  /api/ping            健康检查（CEP 面板连接状态用）

 草稿 = 插件提取的文档信息包（JSON）：doc 元数据 / checks 字段 /
 dxf 字符串 / artworkDataUrl 图稿 dataURL。服务端原样存储不解释。

 启动：python server.py  （默认 127.0.0.1:8787，--port 可改）
===================================================================="""
import argparse
import base64
import errno
import hashlib
import io
import json
import os
import re
import shutil
import socket
import sys
import threading
import time
import urllib.parse
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:  # Windows 控制台中文输出兜底
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent
DRAFT_DIR = ROOT / "ingest_drafts"
DROP_DIR = ROOT / "ingest_drop"
DROP_DONE = DROP_DIR / "_done"
MAX_BODY = 64 * 1024 * 1024          # PNG dataURL 可能很大
DRAFT_KEEP = 50                       # 磁盘上最多保留的草稿数
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_FNAME_RE = re.compile(r"^[A-Za-z0-9._-]+\.json$")

_LOCK = threading.Lock()
_DRAFTS = {}                          # id -> draft dict（内存索引，落盘为准）


# ------------------------------------------------------------------
# 草稿存储 — 文件名先经白名单正则取令牌，resolve() 后校验仍处
# DRAFT_DIR 之内（规范+边界双保险），才进行读写
# ------------------------------------------------------------------
def _safe_draft_file(draft_id):
    """把 id 清洗成合法令牌并返回受 DRAFT_DIR 边界约束的文件 Path。"""
    m = _ID_RE.match(str(draft_id or ""))
    if not m:
        raise ValueError("非法草稿 id（仅允许 [a-z0-9-]）")
    path = (DRAFT_DIR / (m.group(0) + ".json")).resolve()
    if not str(path).startswith(str(DRAFT_DIR.resolve()) + os.sep):
        raise ValueError("路径越界")
    return path


def _scan_disk():
    """启动时从磁盘恢复草稿索引。"""
    if not DRAFT_DIR.is_dir():
        DRAFT_DIR.mkdir(parents=True, exist_ok=True)
        return
    ranked = []
    for entry in sorted(DRAFT_DIR.iterdir()):
        token = _FNAME_RE.match(entry.name)
        if not token:
            continue
        try:
            draft = json.loads((DRAFT_DIR / token.group(0)).read_text(encoding="utf-8"))
            _DRAFTS[draft["id"]] = draft
            ranked.append((draft.get("createdAt", 0), token.group(0)))
        except Exception as exc:
            print("[ingest] 跳过损坏草稿 %s: %s" % (entry.name, exc))
    ranked.sort(reverse=True)
    for _, fname in ranked[DRAFT_KEEP:]:
        token = _FNAME_RE.match(fname)
        if token:
            try:
                (DRAFT_DIR / token.group(0)).unlink()
            except OSError:
                pass


def save_draft(draft):
    path = _safe_draft_file(draft.get("id"))
    with _LOCK:
        _DRAFTS[path.stem] = draft
        DRAFT_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(draft, ensure_ascii=False), encoding="utf-8")
        # 只保留最新 DRAFT_KEEP 份
        ranked = sorted(_DRAFTS.values(), key=lambda d: d.get("createdAt", 0), reverse=True)
        for old in ranked[DRAFT_KEEP:]:
            old_id = str(old.get("id") or "")
            if _ID_RE.match(old_id):
                try:
                    _safe_draft_file(old_id).unlink()
                except OSError:
                    pass
            _DRAFTS.pop(old_id, None)
    return path.stem


def draft_summary(draft):
    doc = draft.get("doc") or {}
    checks = draft.get("checks") or {}
    return {
        "id": draft["id"],
        "createdAt": draft.get("createdAt"),
        "source": draft.get("source"),
        "name": doc.get("name", ""),
        "colorSpace": doc.get("colorSpace", ""),
        "widthMm": doc.get("widthMm"),
        "heightMm": doc.get("heightMm"),
        "liveTextCount": checks.get("liveTextCount"),
        "hasDxf": bool(draft.get("dxf")),
        "hasArtwork": bool(draft.get("artworkDataUrl")),
    }


# ------------------------------------------------------------------
# drop 目录监视线程（host.jsx 脚本通道）
# ------------------------------------------------------------------
def watch_drop_folder(interval=1.0):
    DROP_DIR.mkdir(parents=True, exist_ok=True)
    DROP_DONE.mkdir(parents=True, exist_ok=True)
    while True:
        try:
            for entry in sorted(DROP_DIR.iterdir()):
                token = _FNAME_RE.match(entry.name)
                if not token:
                    continue
                src = DROP_DIR / token.group(0)
                try:
                    draft = json.loads(src.read_text(encoding="utf-8"))
                    if not isinstance(draft, dict) or draft.get("app") != "PrintGuardIngest":
                        raise ValueError("不是 PrintGuardIngest 草稿")
                    if "id" not in draft:
                        draft["id"] = time.strftime("%Y%m%d-%H%M%S", time.localtime()) + "-" + uuid.uuid4().hex[:6]
                    if "createdAt" not in draft:
                        draft["createdAt"] = int(time.time() * 1000)
                    draft.setdefault("source", "illustrator-script")
                    save_draft(draft)
                    shutil.move(str(src), str(DROP_DONE / token.group(0)))
                    print("[ingest] drop 草稿已入库: %s (%s)" % (draft["id"], (draft.get("doc") or {}).get("name", "?")))
                except Exception as exc:
                    print("[ingest] drop 文件无效 %s: %s" % (entry.name, exc))
                    try:
                        shutil.move(str(src), str(DROP_DONE / ("invalid_" + token.group(0))))
                    except OSError:
                        pass
        except Exception as exc:
            print("[ingest] drop 监视异常: %s" % exc)
        time.sleep(interval)


def _pymupdf_module():
    try:
        import pymupdf
        return pymupdf
    except Exception:
        try:
            import fitz
            return fitz
        except Exception:
            return None


def _pdf_render_available():
    if _pymupdf_module() is not None:
        return True
    try:
        import pypdfium2  # noqa: F401
        return True
    except Exception:
        return False


def _pdf_inspect_available():
    return _pymupdf_module() is not None


_PT_TO_MM = 25.4 / 72.0
_PROCESS_CHANNEL_NAMES = {"all", "none", "cyan", "magenta", "yellow", "black"}
_TECH_SPOT_RE = re.compile(r"(cut|die|thru|crease|fold|score|perf|bleed|glue|varnish|dieline|刀|压痕|折|糊|出血)", re.I)


def _decode_pdf_name(raw_name):
    """解码 PDF Name 对象里的 #XX 十六进制转义（如 PANTONE#20485#20C -> PANTONE 485 C）。"""
    s = str(raw_name or "").lstrip("/")
    def _repl(m):
        try:
            return bytes([int(m.group(1), 16)]).decode("utf-8", errors="replace")
        except Exception:
            return m.group(0)
    return re.sub(r"#([0-9A-Fa-f]{2})", _repl, s).strip()


def _rect_to_mm_dict(rect):
    w_pt = max(0.0, float(rect.width))
    h_pt = max(0.0, float(rect.height))
    return {
        "x0Pt": round(float(rect.x0), 2),
        "y0Pt": round(float(rect.y0), 2),
        "x1Pt": round(float(rect.x1), 2),
        "y1Pt": round(float(rect.y1), 2),
        "widthMm": round(w_pt * _PT_TO_MM, 2),
        "heightMm": round(h_pt * _PT_TO_MM, 2),
    }


def _extract_pdf_spots_and_states(doc, page):
    """从页面资源树与相关 xref 中提取真实专色名（Separation/DeviceN）、叠印与透明状态。"""
    spots_seen = {}
    has_overprint = False
    has_transparency = False
    has_rgb_vectors = False
    has_cmyk_vectors = False

    def _record_spot(name):
        decoded = _decode_pdf_name(name)
        if not decoded or decoded.lower() in _PROCESS_CHANNEL_NAMES:
            return
        if decoded not in spots_seen:
            spots_seen[decoded] = {
                "name": decoded,
                "isTechnical": bool(_TECH_SPOT_RE.search(decoded)),
            }

    # 1. 扫描页面资源及关联 XObject / ColorSpace / ExtGState xref（广度有限，防止巨型文档耗时）
    visited = set()
    queue = [page.xref]
    max_scan = 260
    while queue and len(visited) < max_scan:
        xr = queue.pop(0)
        if xr in visited or xr <= 0:
            continue
        visited.add(xr)
        try:
            obj = doc.xref_object(xr, compressed=False)
        except Exception:
            continue
        if not obj:
            continue
        # Separation /<SpotName> ...
        for m in re.finditer(r"/Separation\s+/([^\s/\[\]<>()]+)", obj):
            _record_spot(m.group(1))
        # DeviceN [ /<Name1> /<Name2> ... ]
        for m in re.finditer(r"/DeviceN\s*\[([^\]]+)\]", obj):
            for nm in re.finditer(r"/([^\s/\[\]<>()]+)", m.group(1)):
                _record_spot(nm.group(1))
        # Overprint & Transparency 标志
        if re.search(r"/(?:OP|op)\s+true\b", obj):
            has_overprint = True
        if re.search(r"/Group\b[^>]*/S\s*/Transparency\b", obj) or re.search(r"/S\s*/Transparency\b", obj):
            has_transparency = True
        for ca_m in re.finditer(r"/(?:CA|ca)\s+([0-9]*\.?[0-9]+)", obj):
            try:
                if float(ca_m.group(1)) < 0.999:
                    has_transparency = True
            except ValueError:
                pass
        if re.search(r"/BM\s+/(?!Normal\b|Compatible\b)[A-Za-z]+", obj):
            has_transparency = True
        # 追踪子引用（仅跟踪资源字典常见间接引用，跳过父页树与内容流）
        if any(k in obj for k in ("/Resources", "/ColorSpace", "/ExtGState", "/XObject", "/Group", "/Separation", "/DeviceN")):
            for ref_m in re.finditer(r"\b(\d+)\s+0\s+R\b", obj):
                child = int(ref_m.group(1))
                if child not in visited and child != doc.pdf_catalog():
                    queue.append(child)

    # 2. 扫描页面内容流中的矢量色彩操作符（DeviceRGB: rg/RG, DeviceCMYK: k/K）
    try:
        stream_bytes = page.read_contents() or b""
        if len(stream_bytes) > 2 * 1024 * 1024:
            stream_bytes = stream_bytes[:2 * 1024 * 1024]
        stream_text = stream_bytes.decode("latin-1", errors="ignore")
        if re.search(r"(?:^|[\s\]])[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+(?:rg|RG)(?:\s|$)", stream_text):
            has_rgb_vectors = True
        if re.search(r"(?:^|[\s\]])[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+[-+]?\d*\.?\d+\s+(?:k|K)(?:\s|$)", stream_text):
            has_cmyk_vectors = True
    except Exception:
        pass

    spots = list(spots_seen.values())
    return {
        "spots": spots,
        "technicalSpots": [s["name"] for s in spots if s["isTechnical"]],
        "printSpots": [s["name"] for s in spots if not s["isTechnical"]],
        "hasOverprint": has_overprint,
        "hasTransparency": has_transparency,
        "hasRgbVectors": has_rgb_vectors,
        "hasCmykVectors": has_cmyk_vectors,
    }


def _extract_pdfx_info(doc):
    """提取 PDF/X 合规标识与 OutputIntent 印刷目标条件。"""
    pdfx_version = None
    output_intent = None
    try:
        meta = doc.metadata or {}
        pdf_version = meta.get("format") or None
    except Exception:
        pdf_version = None

    try:
        cat_xref = doc.pdf_catalog()
        cat_obj = doc.xref_object(cat_xref, compressed=False) if cat_xref > 0 else ""
        # 检查 Info / XMP 中的 GTS_PDFXVersion
        try:
            xmp = doc.get_xml_metadata() or ""
            m_xmp = re.search(r"GTS_PDFXVersion[^>]*>([^<]+)<", xmp)
            if m_xmp:
                pdfx_version = m_xmp.group(1).strip()
        except Exception:
            pass
        # 检查 Catalog /OutputIntents
        m_oi = re.search(r"/OutputIntents\s*\[([^\]]+)\]", cat_obj)
        oi_chunks = []
        if m_oi:
            oi_chunks.append(m_oi.group(1))
            for ref_m in re.finditer(r"\b(\d+)\s+0\s+R\b", m_oi.group(1)):
                try:
                    oi_chunks.append(doc.xref_object(int(ref_m.group(1)), compressed=False))
                except Exception:
                    pass
        oi_joined = "\n".join(oi_chunks)
        m_cond = re.search(r"/OutputConditionIdentifier\s*\(([^)]+)\)", oi_joined)
        if m_cond:
            output_intent = m_cond.group(1).strip()
        elif re.search(r"/Info\s*\(([^)]+)\)", oi_joined):
            output_intent = re.search(r"/Info\s*\(([^)]+)\)", oi_joined).group(1).strip()
    except Exception:
        pass

    return {
        "pdfVersion": pdf_version,
        "pdfxVersion": pdfx_version,
        "outputIntent": output_intent,
    }


def inspect_pdf_bytes(pdf_bytes, page_index=0, dpi=200, max_dim=2200):
    """生产级真实 PDF 印前深度体检 + 200 DPI 预览渲染。
    优先使用 PyMuPDF 提取真实盒框/四边出血/字体嵌入/图像有效 DPI/RGB/专色/透明/叠印；
    本机未装 PyMuPDF 时自动降级至 pypdfium2 基础渲染，并诚实标注 inspectionSupported=False。"""
    if not pdf_bytes or not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise ValueError("上传的文件不是有效的 PDF 文档")

    file_sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    file_size = len(pdf_bytes)
    pymupdf = _pymupdf_module()

    if pymupdf is None:
        # 优雅降级至 pypdfium2（仅基础光栅与物理尺寸）
        basic = render_pdf_bytes(pdf_bytes, page_index=page_index, dpi=dpi, max_dim=max_dim)
        basic.update({
            "sha256": file_sha256,
            "fileSizeBytes": file_size,
            "inspectEngine": "pypdfium2-basic",
            "inspectionSupported": False,
            "inspection": None,
        })
        return basic

    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        page_count = len(doc)
        if page_count <= 0:
            raise ValueError("PDF 文档不包含任何页面")
        idx = max(0, min(int(page_index or 0), page_count - 1))
        page = doc[idx]

        # 1. 盒框与四边真实出血计算
        page_xref_obj = ""
        try:
            page_xref_obj = doc.xref_object(page.xref, compressed=False)
        except Exception:
            pass
        has_explicit_trim = bool(re.search(r"/TrimBox\b", page_xref_obj))
        has_explicit_bleed = bool(re.search(r"/BleedBox\b", page_xref_obj))

        media_rect = page.mediabox
        crop_rect = page.cropbox
        trim_rect = page.trimbox
        bleed_rect = page.bleedbox

        outer_for_bleed = bleed_rect if has_explicit_bleed else media_rect
        bleed_info = {
            "hasExplicitTrimBox": has_explicit_trim,
            "hasExplicitBleedBox": has_explicit_bleed,
            "topMm": None,
            "bottomMm": None,
            "leftMm": None,
            "rightMm": None,
            "minMm": None,
        }
        if has_explicit_trim:
            left_mm = max(0.0, round((float(trim_rect.x0) - float(outer_for_bleed.x0)) * _PT_TO_MM, 2))
            right_mm = max(0.0, round((float(outer_for_bleed.x1) - float(trim_rect.x1)) * _PT_TO_MM, 2))
            top_mm = max(0.0, round((float(trim_rect.y0) - float(outer_for_bleed.y0)) * _PT_TO_MM, 2))
            bottom_mm = max(0.0, round((float(outer_for_bleed.y1) - float(trim_rect.y1)) * _PT_TO_MM, 2))
            bleed_info.update({
                "topMm": top_mm,
                "bottomMm": bottom_mm,
                "leftMm": left_mm,
                "rightMm": right_mm,
                "minMm": min(top_mm, bottom_mm, left_mm, right_mm),
            })

        # 2. 字体与活动文字审计
        raw_fonts = page.get_fonts(full=True) or []
        fonts = []
        unembedded_fonts = []
        seen_font_names = set()
        for f in raw_fonts:
            # (xref, ext, type, basefont, name, encoding, referencer)
            f_ext = str(f[1] or "n/a")
            f_type = str(f[2] or "")
            f_base = str(f[3] or f[4] or "Unknown")
            embedded = f_ext.lower() != "n/a"
            subset = ("+" in f_base and len(f_base.split("+", 1)[0]) == 6)
            if f_base not in seen_font_names:
                seen_font_names.add(f_base)
                fonts.append({
                    "name": f_base,
                    "type": f_type,
                    "embedded": embedded,
                    "subset": subset,
                })
                if not embedded:
                    unembedded_fonts.append(f_base)

        live_text = (page.get_text("text") or "").strip()
        live_text_chars = len(re.sub(r"\s+", "", live_text))

        # 3. 嵌入图像有效 DPI 与色彩空间审计
        page_w_pt = max(1.0, float(page.rect.width))
        page_h_pt = max(1.0, float(page.rect.height))
        raw_imgs = page.get_image_info(xrefs=True) or []
        images = []
        low_res_images = []
        critical_low_res_images = []
        rgb_images = []
        min_eff_dpi = None

        for img_idx, im in enumerate(raw_imgs[:60]):
            px_w = int(im.get("width") or 0)
            px_h = int(im.get("height") or 0)
            bbox = im.get("bbox") or (0, 0, 0, 0)
            draw_w_pt = max(0.01, float(bbox[2]) - float(bbox[0]))
            draw_h_pt = max(0.01, float(bbox[3]) - float(bbox[1]))
            eff_dpi_x = px_w / (draw_w_pt / 72.0) if px_w > 0 else 0.0
            eff_dpi_y = px_h / (draw_h_pt / 72.0) if px_h > 0 else 0.0
            eff_dpi = round(min(eff_dpi_x, eff_dpi_y)) if (eff_dpi_x > 0 and eff_dpi_y > 0) else 0
            cs_name = str(im.get("cs-name") or "")
            cs_n = int(im.get("colorspace") or 0)
            is_rgb = ("rgb" in cs_name.lower()) or (cs_n == 3 and "lab" not in cs_name.lower() and "cal" not in cs_name.lower())
            is_cmyk = ("cmyk" in cs_name.lower()) or (cs_n == 4)
            bbox_norm = [
                round(max(0.0, min(1.0, float(bbox[0]) / page_w_pt)), 4),
                round(max(0.0, min(1.0, float(bbox[1]) / page_h_pt)), 4),
                round(max(0.0, min(1.0, float(bbox[2]) / page_w_pt)), 4),
                round(max(0.0, min(1.0, float(bbox[3]) / page_h_pt)), 4),
            ]
            entry = {
                "index": img_idx + 1,
                "pixelWidth": px_w,
                "pixelHeight": px_h,
                "effectiveDpi": eff_dpi,
                "colorSpace": cs_name or ("DeviceRGB" if is_rgb else ("DeviceCMYK" if is_cmyk else "Other")),
                "isRgb": is_rgb,
                "isCmyk": is_cmyk,
                "bboxNorm": bbox_norm,
            }
            images.append(entry)
            if eff_dpi > 0:
                if min_eff_dpi is None or eff_dpi < min_eff_dpi:
                    min_eff_dpi = eff_dpi
                if eff_dpi < 150:
                    critical_low_res_images.append(entry)
                if eff_dpi < 250:
                    low_res_images.append(entry)
            if is_rgb:
                rgb_images.append(entry)

        # 4. 专色、叠印、透明与矢量色彩空间
        cs_state = _extract_pdf_spots_and_states(doc, page)
        pdfx_info = _extract_pdfx_info(doc)

        # 5. 高精度 PNG 渲染（受 max_dim 保护避免浏览器纹理爆显存）
        scale = max(0.5, min(float(dpi or 200) / 72.0, 4.5))
        if max(page_w_pt, page_h_pt) * scale > max_dim:
            scale = max_dim / max(page_w_pt, page_h_pt, 1.0)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        png_bytes = pix.tobytes("png")
        png_b64 = base64.b64encode(png_bytes).decode("ascii")

        return {
            "ok": True,
            "sha256": file_sha256,
            "fileSizeBytes": file_size,
            "pageCount": page_count,
            "pageIndex": idx,
            "widthMm": round(page_w_pt * _PT_TO_MM, 2),
            "heightMm": round(page_h_pt * _PT_TO_MM, 2),
            "pixelWidth": pix.width,
            "pixelHeight": pix.height,
            "dpi": round(scale * 72.0),
            "dataUrl": "data:image/png;base64," + png_b64,
            "inspectEngine": "pymupdf",
            "inspectionSupported": True,
            "inspection": {
                "boxes": {
                    "media": _rect_to_mm_dict(media_rect),
                    "crop": _rect_to_mm_dict(crop_rect),
                    "trim": _rect_to_mm_dict(trim_rect) if has_explicit_trim else None,
                    "bleed": _rect_to_mm_dict(bleed_rect) if has_explicit_bleed else None,
                },
                "bleed": bleed_info,
                "pdfx": pdfx_info,
                "fonts": {
                    "count": len(fonts),
                    "unembeddedCount": len(unembedded_fonts),
                    "unembedded": unembedded_fonts,
                    "items": fonts[:40],
                    "liveTextCharCount": live_text_chars,
                    "hasLiveText": live_text_chars > 0,
                },
                "images": {
                    "count": len(raw_imgs),
                    "minEffectiveDpi": min_eff_dpi,
                    "lowResCount": len(low_res_images),
                    "criticalLowResCount": len(critical_low_res_images),
                    "rgbCount": len(rgb_images),
                    "lowResItems": low_res_images[:12],
                    "rgbItems": rgb_images[:12],
                },
                "color": {
                    "hasRgbImages": len(rgb_images) > 0,
                    "hasRgbVectors": cs_state["hasRgbVectors"],
                    "hasRgbObjects": len(rgb_images) > 0 or cs_state["hasRgbVectors"],
                    "hasCmykVectors": cs_state["hasCmykVectors"],
                    "spots": cs_state["spots"],
                    "technicalSpots": cs_state["technicalSpots"],
                    "printSpots": cs_state["printSpots"],
                },
                "graphics": {
                    "hasOverprint": cs_state["hasOverprint"],
                    "hasTransparency": cs_state["hasTransparency"],
                },
            },
        }
    finally:
        doc.close()


def render_pdf_bytes(pdf_bytes, page_index=0, dpi=200, max_dim=2200):
    """使用 pypdfium2 将真实 PDF 页面光栅化为 PNG，并提取真实物理毫米尺寸（pt -> mm）。"""
    import pypdfium2 as pdfium
    if not pdf_bytes or not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise ValueError("上传的文件不是有效的 PDF 文档")
    doc = pdfium.PdfDocument(pdf_bytes)
    try:
        page_count = len(doc)
        if page_count <= 0:
            raise ValueError("PDF 文档不包含任何页面")
        idx = max(0, min(int(page_index or 0), page_count - 1))
        page = doc[idx]
        try:
            w_pt, h_pt = page.get_size()
            width_mm = round(float(w_pt) * 25.4 / 72.0, 2)
            height_mm = round(float(h_pt) * 25.4 / 72.0, 2)
            # 按目标 DPI 缩放并限制最大像素边长，兼顾清晰度与浏览器纹理显存
            scale = max(0.5, min(float(dpi or 200) / 72.0, 4.5))
            if max(w_pt, h_pt) * scale > max_dim:
                scale = max_dim / max(w_pt, h_pt, 1.0)
            bitmap = page.render(scale=scale)
            try:
                pil_img = bitmap.to_pil()
                if pil_img.mode not in ("RGB", "RGBA"):
                    pil_img = pil_img.convert("RGB")
                buf = io.BytesIO()
                pil_img.save(buf, format="PNG", optimize=True)
                png_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
                return {
                    "ok": True,
                    "pageCount": page_count,
                    "pageIndex": idx,
                    "widthMm": width_mm,
                    "heightMm": height_mm,
                    "pixelWidth": pil_img.width,
                    "pixelHeight": pil_img.height,
                    "dpi": round(scale * 72.0),
                    "dataUrl": "data:image/png;base64," + png_b64,
                }
            finally:
                try:
                    bitmap.close()
                except Exception:
                    pass
        finally:
            try:
                page.close()
            except Exception:
                pass
    finally:
        try:
            doc.close()
        except Exception:
            pass


# ------------------------------------------------------------------
# HTTP Handler
# ------------------------------------------------------------------
class IngestHandler(SimpleHTTPRequestHandler):
    # 显式锁定静态资产 MIME，防止部分 Windows 注册表将 .js 映射为 text/plain 导致 Web Worker 拒绝加载
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".html": "text/html; charset=utf-8",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # 避免本机静态工作台在版本更新后被浏览器强缓存旧版 JS/CSS
        path_clean = (self.path or "").split("?", 1)[0].lower()
        if path_clean.endswith((".html", ".js", ".css", ".mjs")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    # ---- CORS（仅放行本机源与 CEP/file:// null 源，禁止公网页面跨域调用本机接口）----
    def _allowed_origin(self):
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return None
        if origin == "null":
            return "null"
        if re.match(r"^https?://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$", origin, re.I):
            return origin
        return None

    def _cors(self):
        allowed = self._allowed_origin()
        if allowed:
            self.send_header("Access-Control-Allow-Origin", allowed)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/ping":
            self._json(200, {"ok": True, "service": "printguard-ingest", "drafts": len(_DRAFTS),
                             "pdfRenderSupported": _pdf_render_available(),
                             "pdfInspectSupported": _pdf_inspect_available(),
                             "pdfInspectEngine": "pymupdf" if _pdf_inspect_available() else ("pypdfium2" if _pdf_render_available() else "none"),
                             "serverTime": int(time.time() * 1000)})
            return
        if path == "/api/drafts":
            with _LOCK:
                keys = sorted(_DRAFTS, key=lambda k: _DRAFTS[k].get("createdAt", 0), reverse=True)
                items = [draft_summary(_DRAFTS[k]) for k in keys]
            self._json(200, {"drafts": items})
            return
        m = re.match(r"^/api/draft/([a-z0-9-]+)$", path)
        if m:
            with _LOCK:
                draft = _DRAFTS.get(m.group(1))
            if draft is None:
                self._json(404, {"error": "草稿不存在或已清理"})
            else:
                self._json(200, draft)
            return
        if path == "/":
            self.send_response(302)
            self.send_header("Location", "/index.html")
            self.end_headers()
            return
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        if path in ("/api/render-pdf", "/api/inspect-pdf"):
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            if length <= 0 or length > MAX_BODY:
                self._json(400, {"error": "PDF 请求体为空或超过 %dMB 上限" % (MAX_BODY // 1048576)})
                return
            raw = self.rfile.read(length)
            qs = urllib.parse.parse_qs(parsed.query)
            page_idx = int((qs.get("page") or ["0"])[0] or 0)
            dpi = int((qs.get("dpi") or ["200"])[0] or 200)
            ctype = (self.headers.get("Content-Type") or "").lower()
            try:
                if "application/json" in ctype:
                    payload = json.loads(raw.decode("utf-8"))
                    b64 = str(payload.get("pdfBase64") or "")
                    if "," in b64:
                        b64 = b64.split(",", 1)[1]
                    pdf_bytes = base64.b64decode(b64)
                    if "page" in payload:
                        page_idx = int(payload.get("page") or 0)
                    if "dpi" in payload:
                        dpi = int(payload.get("dpi") or 200)
                else:
                    pdf_bytes = raw
                if path == "/api/inspect-pdf":
                    result = inspect_pdf_bytes(pdf_bytes, page_index=page_idx, dpi=dpi)
                else:
                    # /api/render-pdf 保留向后兼容；若装有 pymupdf 则同样返回基础渲染字段
                    if _pymupdf_module() is not None:
                        result = inspect_pdf_bytes(pdf_bytes, page_index=page_idx, dpi=dpi)
                    else:
                        result = render_pdf_bytes(pdf_bytes, page_index=page_idx, dpi=dpi)
                self._json(200, result)
            except ImportError:
                self._json(501, {"error": "本机未安装 pymupdf 或 pypdfium2，无法在服务端解析 PDF"})
            except ValueError as exc:
                self._json(400, {"error": str(exc)})
            except Exception as exc:
                self._json(500, {"error": "PDF 解析失败: %s" % exc})
            return

        if path != "/api/ingest":
            self._json(404, {"error": "未知接口，仅支持 POST /api/ingest、/api/inspect-pdf 或 /api/render-pdf"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._json(400, {"error": "请求体为空或超过 %dMB 上限" % (MAX_BODY // 1048576)})
            return
        raw = self.rfile.read(length)
        try:
            draft = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            self._json(400, {"error": "JSON 解析失败: %s" % exc})
            return
        if not isinstance(draft, dict) or draft.get("app") != "PrintGuardIngest":
            self._json(400, {"error": "payload.app 必须为 PrintGuardIngest"})
            return
        if "id" in draft:
            _safe_draft_file(draft["id"])  # id 白名单校验（异常直接 400）
        draft.setdefault("id", time.strftime("%Y%m%d-%H%M%S", time.localtime()) + "-" + uuid.uuid4().hex[:6])
        draft.setdefault("createdAt", int(time.time() * 1000))
        draft.setdefault("source", "illustrator-cep")
        saved_id = save_draft(draft)
        doc = draft.get("doc") or {}
        print("[ingest] 收到草稿 %s — %s (%sx%s mm, %s)" % (
            saved_id, doc.get("name", "?"), doc.get("widthMm", "?"),
            doc.get("heightMm", "?"), doc.get("colorSpace", "?")))
        host = self.headers.get("Host") or ("127.0.0.1:%d" % self.server.server_port)
        self._json(200, {"ok": True, "id": saved_id,
                         "openUrl": "http://%s/index.html#ingest=%s" % (host, saved_id)})

    def log_message(self, fmt, *args):  # 静态请求不刷屏，仅记录非成功状态
        try:
            status = args[1] if len(args) >= 2 else ""
            if status and not str(status).startswith(("200", "204", "302", "304")):
                sys.stderr.write("[http] " + (fmt % args) + "\n")
        except Exception:
            pass


class IngestServer(ThreadingHTTPServer):
    # Windows: SO_REUSEADDR 语义是"允许抢占"，必须改用 SO_EXCLUSIVEADDRUSE
    # 才能拒绝第二个绑定者；非 Windows 保持默认（EADDRINUSE 天然生效）。
    allow_reuse_address = (os.name != 'nt')

    def server_bind(self):
        if os.name == 'nt':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    parser = argparse.ArgumentParser(description="PrintGuard Pro ingest server")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--host", default="127.0.0.1")
    args = parser.parse_args()

    _scan_disk()
    threading.Thread(target=watch_drop_folder, daemon=True).start()

    try:
        server = IngestServer((args.host, args.port), IngestHandler)
    except OSError as err:
        winerr = getattr(err, "winerror", None)
        if winerr == 10048 or err.errno == errno.EADDRINUSE:
            # Windows WinError 10048 / POSIX EADDRINUSE —— 端口已被占用
            print("[ingest] 端口 %d 已被占用 —— 可能已有一个 server.py 在运行（这正是工作台正在连接的那个）。"
                  % args.port, file=sys.stderr)
        elif winerr == 10013:
            # Windows WinError 10013 (WSAEACCES) —— 被其他程序独占或权限不足
            print("[ingest] 端口 %d 被其他程序占用（或权限不足，如 Hyper-V 保留段）。"
                  % args.port, file=sys.stderr)
        else:
            print("[ingest] 监听失败: %s" % err, file=sys.stderr)
        print("换端口启动: python server.py --port 8788", file=sys.stderr)
        sys.exit(1)
    print("=" * 62)
    print(" PrintGuard Pro Ingest Server")
    print("   监听   : %s:%d" % (args.host, args.port))
    print("   工作台 : http://%s:%d/index.html" % (args.host, args.port))
    print("   草稿数 : %d（磁盘 %s）" % (len(_DRAFTS), DRAFT_DIR))
    print("   drop   : %s" % DROP_DIR)
    print("   接口   : POST /api/ingest · GET /api/drafts · GET /api/ping")
    print("   Ctrl+C 停止")
    print("=" * 62)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[server] 已停止")


if __name__ == "__main__":
    main()
