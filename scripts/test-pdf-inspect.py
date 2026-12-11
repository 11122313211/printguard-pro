# -*- coding: utf-8 -*-
"""PrintGuard Pro · 真实 PDF 印前深度体检接口单元测试
验证：
  1. 含明确缺陷的 PDF（不对称缺出血、低清 100 DPI RGB 位图、未嵌入字体、活动文字、Separation 专色）准确检出
  2. 无 TrimBox 的 PDF 诚实标为 hasExplicitTrimBox=False / minMm=None（绝不伪造 3mm）
  3. SHA-256 指纹与真实字节哈希严格一致
  4. HTTP 端点 /api/ping、/api/inspect-pdf 与本地 CORS 白名单生效（拒绝公网 Origin）
运行：python scripts/test-pdf-inspect.py
"""
import base64
import hashlib
import io
import json
import sys
import threading
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def make_defect_pdf_bytes():
    """构造含真实印前缺陷的 PDF：
    - MediaBox 300x200 pt；TrimBox 左边出血 0mm，右/上/下出血 3mm (8.504 pt)
    - 1 张 100x100 px RGB 图片画在 72x72 pt (1x1 英寸) -> 100 DPI 低清 + RGB
    - 1 段未嵌入 Type1 Helvetica 活动文字
    - 2 个真实 Separation 专色：CutContour（技术刀线）与 PANTONE 485 C（印刷专色）
    - 1 个含 OP=true 和 ca=0.5 的 ExtGState（叠印 + 透明）
    """
    import pymupdf
    from PIL import Image

    doc = pymupdf.open()
    page = doc.new_page(width=300, height=200)
    # 左边 0pt (0mm) 出血，其余三边 8.504pt (3.00mm)
    page.set_trimbox(pymupdf.Rect(0, 8.504, 291.496, 191.496))
    page.set_bleedbox(pymupdf.Rect(0, 0, 300, 200))
    page.insert_text((30, 50), "PrintGuard Real PDF Audit", fontsize=12)

    buf = io.BytesIO()
    Image.new("RGB", (100, 100), (235, 30, 60)).save(buf, format="PNG")
    page.insert_image(pymupdf.Rect(40, 60, 112, 132), stream=buf.getvalue())

    # 注入真实 Separation ColorSpace 与 ExtGState 到页面资源字典
    cs1 = doc.get_new_xref()
    doc.update_object(cs1, "[ /Separation /CutContour /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0 0] /N 1 >> ]")
    cs2 = doc.get_new_xref()
    doc.update_object(cs2, "[ /Separation /PANTONE#20485#20C /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 0.95 1 0] /N 1 >> ]")
    gs1 = doc.get_new_xref()
    doc.update_object(gs1, "<< /Type /ExtGState /OP true /op true /OPM 1 /ca 0.5 >>")
    res_type, res_val = doc.xref_get_key(page.xref, "Resources")
    res_xref = int(res_val.split()[0]) if res_type == "xref" else page.xref
    prefix = "" if res_type == "xref" else "Resources/"
    doc.xref_set_key(res_xref, prefix + "ColorSpace/CSCut", f"{cs1} 0 R")
    doc.xref_set_key(res_xref, prefix + "ColorSpace/CSBrand", f"{cs2} 0 R")
    doc.xref_set_key(res_xref, prefix + "ExtGState/GS1", f"{gs1} 0 R")

    raw = doc.tobytes()
    doc.close()
    return raw


def make_no_trimbox_pdf_bytes():
    import pymupdf
    doc = pymupdf.open()
    doc.new_page(width=283.465, height=198.425)  # 100 x 70 mm, 无显式 TrimBox
    raw = doc.tobytes()
    doc.close()
    return raw


def run_tests():
    if not server._pdf_inspect_available():
        print("[SKIP] 本机未安装 pymupdf，跳过深度 PDF 体检断言")
        return

    # 1. 缺陷 PDF 深度体检断言
    defect_bytes = make_defect_pdf_bytes()
    expected_sha = hashlib.sha256(defect_bytes).hexdigest()
    res = server.inspect_pdf_bytes(defect_bytes, page_index=0, dpi=150)

    assert res["ok"] is True
    assert res["inspectEngine"] == "pymupdf"
    assert res["inspectionSupported"] is True
    assert res["sha256"] == expected_sha
    assert res["dataUrl"].startswith("data:image/png;base64,")

    ins = res["inspection"]
    assert ins["bleed"]["hasExplicitTrimBox"] is True
    assert ins["bleed"]["leftMm"] == 0.0, f"expected leftMm=0, got {ins['bleed']}"
    assert abs(ins["bleed"]["rightMm"] - 3.0) < 0.05, f"expected rightMm~3, got {ins['bleed']}"
    assert ins["bleed"]["minMm"] == 0.0

    assert ins["fonts"]["unembeddedCount"] >= 1, f"expected unembedded font: {ins['fonts']}"
    assert ins["fonts"]["hasLiveText"] is True

    assert ins["images"]["count"] == 1
    assert ins["images"]["minEffectiveDpi"] is not None and ins["images"]["minEffectiveDpi"] <= 105, ins["images"]
    assert ins["images"]["criticalLowResCount"] == 1
    assert ins["images"]["rgbCount"] == 1

    assert ins["color"]["hasRgbObjects"] is True
    assert "CutContour" in ins["color"]["technicalSpots"], ins["color"]
    assert "PANTONE 485 C" in ins["color"]["printSpots"], ins["color"]
    assert ins["graphics"]["hasOverprint"] is True
    assert ins["graphics"]["hasTransparency"] is True
    print("[PASS] 1. 真实缺陷 PDF 深度体检（出血/字体/低清DPI/RGB/专色/叠印/透明/SHA-256）")

    # 2. 无 TrimBox 诚实降级断言
    plain_bytes = make_no_trimbox_pdf_bytes()
    res2 = server.inspect_pdf_bytes(plain_bytes)
    assert res2["inspection"]["bleed"]["hasExplicitTrimBox"] is False
    assert res2["inspection"]["bleed"]["minMm"] is None
    assert abs(res2["widthMm"] - 100.0) < 0.1
    assert abs(res2["heightMm"] - 70.0) < 0.1
    print("[PASS] 2. 无 TrimBox PDF 诚实返回 minMm=None（绝不伪造 3mm）")

    # 3. 实时 HTTP 端点与 CORS 白名单断言
    httpd = server.IngestServer(("127.0.0.1", 0), server.IngestHandler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        # /api/ping + 本地 Origin 放行
        req_ok = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/ping",
            headers={"Origin": "http://127.0.0.1:8787"},
        )
        with urllib.request.urlopen(req_ok, timeout=5) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            assert body["pdfInspectSupported"] is True
            assert body["pdfInspectEngine"] == "pymupdf"
            assert resp.headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:8787"

        # 公网 Origin 拒绝回显 ACAO
        req_ext = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/ping",
            headers={"Origin": "https://evil.example.com"},
        )
        with urllib.request.urlopen(req_ext, timeout=5) as resp:
            assert resp.headers.get("Access-Control-Allow-Origin") is None

        # POST /api/inspect-pdf JSON 路径
        payload = json.dumps({
            "pdfBase64": base64.b64encode(defect_bytes).decode("ascii"),
            "page": 0,
            "dpi": 150,
        }).encode("utf-8")
        req_pdf = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/inspect-pdf",
            data=payload,
            headers={"Content-Type": "application/json", "Origin": "null"},
            method="POST",
        )
        with urllib.request.urlopen(req_pdf, timeout=10) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            assert body["ok"] is True
            assert body["sha256"] == expected_sha
            assert body["inspection"]["images"]["criticalLowResCount"] == 1
            assert resp.headers.get("Access-Control-Allow-Origin") == "null"
        print("[PASS] 3. HTTP /api/ping、/api/inspect-pdf 与本地 CORS 白名单")
    finally:
        httpd.shutdown()
        httpd.server_close()

    print("ALL PDF INSPECT TESTS PASSED.")


if __name__ == "__main__":
    run_tests()
