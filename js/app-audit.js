/* ====================================================================
 * PrintGuard Pro · Unified Truth Preflight Engine (js/app-audit.js)
 * --------------------------------------------------------------------
 * 职责（生产级单一真源体检引擎，零外部依赖，浏览器 & Node UMD 双端可测）：
 *   1. 严格隔离 REAL_JOB（真实审稿）与 DEMO_SANDBOX（教学演示样张），杜绝假数据污染真实报告；
 *   2. 汇聚多源真实证据：PDF 内部体检（TrimBox/BleedBox/字体/有效DPI/RGB/专色/叠印透明）、
 *      Illustrator 桥接真值、DXF 拓扑实算、纯母版像素软打样 ΔE₀₀/TAC、Color Workshop 门禁；
 *   3. 诚实降级原则（Honest Degradation）：当前文件格式无法自动核验的项显式标为 UNVERIFIED，
 *      绝不伪造 PASS 或套用演示默认值；
 *   4. 审稿裁决状态机与交付产物生成：
 *      - 微信/企微一键复制人话退改清单
 *      - 单页离线自包含 HTML 审稿退改单/放行单（内嵌 2D/3D 截图 + SHA-256 指纹）
 *      - 机读放行 JSON（对接 color-workshop 工艺护照门禁 & PrintOps CIP3 油墨覆盖率）
 * 自测：node js/app-audit.js
 * ==================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PrintGuardAudit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCHEMA_VERSION = '2.0.0';

  var SOURCE_LABELS = {
    'pdf-parser': 'PDF 内部结构',
    'illustrator-bridge': 'Illustrator 桥接',
    'pixel-audit': '母版像素实测',
    'dxf-parser': 'DXF 拓扑实算',
    'workshop-bridge': 'Color Workshop 工艺库',
    'barcode-engine': 'GS1 条码引擎',
    'demo-sandbox': '教学演示模拟',
    'unverifiable': '待人工核验'
  };

  var DECISION_LABELS = {
    PENDING: '待审稿裁决',
    REJECT: '退回修改 (REJECT)',
    CONDITIONAL_APPROVE: '有条件放行 (CONDITIONAL)',
    APPROVE: '批准下版 (APPROVE)'
  };

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function makeItem(spec, manualAcks) {
    var ackMap = manualAcks && typeof manualAcks === 'object' ? manualAcks : {};
    var ack = ackMap[spec.id] || null;
    var normalizedAck = ack
      ? { acknowledged: !!ack.acknowledged, note: String(ack.note || ''), at: ack.at || null }
      : { acknowledged: false, note: '', at: null };
    return {
      id: spec.id,
      title: spec.title,
      category: spec.category || 'process',
      source: spec.source || 'unverifiable',
      sourceLabel: SOURCE_LABELS[spec.source] || spec.source || '未知来源',
      status: spec.status || 'UNVERIFIED',
      tier: spec.tier || 'HUMAN_CONFIRM',
      threshold: spec.threshold || '-',
      measured: spec.measured || '-',
      what: spec.what || '',
      impact: spec.impact || '',
      suggestion: spec.suggestion || '',
      locateHint: spec.locateHint || null,
      evidence: spec.evidence || null,
      manualAck: normalizedAck
    };
  }

  /* ------------------------------------------------------------------
   * DXF 刀模拓扑真实统计（替代旧版硬编码 "PASSED 无悬空碎线"）
   * ------------------------------------------------------------------ */
  function analyzeDxfTopology(customDxf) {
    if (!customDxf || !Array.isArray(customDxf.entities)) return null;
    var cutCount = 0;
    var creaseCount = 0;
    var endpointBuckets = Object.create(null);

    function ptKey(x, y) {
      /* 0.5mm 容差网格聚合端点，检测未闭合悬空刀线 */
      return Math.round(Number(x || 0) * 2) + ',' + Math.round(Number(y || 0) * 2);
    }
    function bumpEndpoint(x, y) {
      var k = ptKey(x, y);
      endpointBuckets[k] = (endpointBuckets[k] || 0) + 1;
    }

    for (var i = 0; i < customDxf.entities.length; i++) {
      var e = customDxf.entities[i];
      if (!e) continue;
      var cls = String(e.classification || e.semantic || '').toLowerCase();
      var isCut = cls === 'cut' || cls === 'thru' || cls === 'die';
      var isCrease = cls === 'crease' || cls === 'fold' || cls === 'perf' || cls === 'score';
      if (isCut) {
        cutCount++;
        if (e.type === 'LINE') {
          bumpEndpoint(e.x1, e.y1);
          bumpEndpoint(e.x2, e.y2);
        } else if ((e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && Array.isArray(e.points) && e.points.length >= 2) {
          if (!e.closed) {
            var p0 = e.points[0];
            var pn = e.points[e.points.length - 1];
            var dx = (p0.x - pn.x), dy = (p0.y - pn.y);
            if (Math.hypot(dx, dy) > 0.5) {
              bumpEndpoint(p0.x, p0.y);
              bumpEndpoint(pn.x, pn.y);
            }
          }
        }
      } else if (isCrease) {
        creaseCount++;
      }
    }

    var danglingEndpoints = 0;
    var keys = Object.keys(endpointBuckets);
    for (var j = 0; j < keys.length; j++) {
      if (endpointBuckets[keys[j]] === 1) danglingEndpoints++;
    }

    var b = customDxf.bounds || {};
    var widthMm = (typeof b.width === 'number') ? Number(b.width.toFixed(1)) : null;
    var heightMm = (typeof b.height === 'number') ? Number(b.height.toFixed(1)) : null;

    return {
      cutCount: cutCount,
      creaseCount: creaseCount,
      totalEntities: customDxf.entities.length,
      danglingEndpoints: danglingEndpoints,
      widthMm: widthMm,
      heightMm: heightMm,
      foldableFaces: typeof customDxf.foldableFaces === 'number' ? customDxf.foldableFaces : null
    };
  }

  /* ------------------------------------------------------------------
   * REAL_JOB 真实体检规则汇聚（绝不引用任何演示假开关）
   * ------------------------------------------------------------------ */
  function evaluateRealJob(ctx) {
    var pdf = ctx.pdfInspection || null;
    var draft = ctx.ingestDraft || null;
    var draftDoc = (draft && draft.doc) || {};
    var draftChecks = (draft && draft.checks) || {};
    var dxf = ctx.dxfAudit || null;
    var px = ctx.pixelAudit || {};
    var ws = ctx.workshopGate || null;
    var job = ctx.jobMeta || {};
    var acks = ctx.manualAcks || {};
    var items = [];

    /* 1. 色彩空间与 RGB 资产 */
    if (pdf && pdf.color) {
      var rgbImgCnt = (pdf.images && pdf.images.rgbCount) || 0;
      var hasRgbVec = !!pdf.color.hasRgbVectors;
      if (pdf.color.hasRgbObjects) {
        var firstRgb = pdf.images && pdf.images.rgbItems && pdf.images.rgbItems[0];
        var detailParts = [];
        if (rgbImgCnt > 0) detailParts.push(rgbImgCnt + ' 张 RGB 位图');
        if (hasRgbVec) detailParts.push('含 RGB 矢量色');
        items.push(makeItem({
          id: 'color_space',
          title: '色彩空间模式 (Color Space)',
          category: 'color',
          source: 'pdf-parser',
          status: 'FAIL',
          tier: 'HUMAN_CONFIRM',
          threshold: '纯 CMYK / 专色（无 DeviceRGB）',
          measured: '检出 ' + detailParts.join(' + '),
          what: 'PDF 内存在 RGB 色彩对象（' + detailParts.join('、') + '）。',
          impact: 'RGB 鲜艳色超出四色油墨色域，直接进 RIP 转换容易发灰偏色，客户验收极易扯皮。',
          suggestion: '在 Illustrator / InDesign 中转为目标印刷 ICC（如 FOGRA39）并核对偏色，或与客户确认软打样效果后再下版。',
          locateHint: firstRgb && firstRgb.bboxNorm ? { type: 'bboxNorm', bboxNorm: firstRgb.bboxNorm, label: 'RGB 位图' } : null,
          evidence: { rgbImageCount: rgbImgCnt, hasRgbVectors: hasRgbVec }
        }, acks));
      } else {
        items.push(makeItem({
          id: 'color_space',
          title: '色彩空间模式 (Color Space)',
          category: 'color',
          source: 'pdf-parser',
          status: 'PASS',
          tier: 'INFO',
          threshold: '纯 CMYK / 专色（无 DeviceRGB）',
          measured: '未检出 DeviceRGB 对象' + (pdf.pdfx && pdf.pdfx.outputIntent ? (' · ' + pdf.pdfx.outputIntent) : ''),
          what: '页面未检出 DeviceRGB 图像或矢量色。',
          impact: '色彩通道符合四色印刷制版规范。',
          suggestion: '保持当前色彩配置输出即可。',
          evidence: { outputIntent: pdf.pdfx && pdf.pdfx.outputIntent }
        }, acks));
      }
    } else if (draftDoc.colorSpace) {
      var csUpper = String(draftDoc.colorSpace).toUpperCase();
      if (csUpper === 'RGB') {
        items.push(makeItem({
          id: 'color_space',
          title: '色彩空间模式 (Color Space)',
          category: 'color',
          source: 'illustrator-bridge',
          status: 'FAIL',
          tier: 'HUMAN_CONFIRM',
          threshold: '文档色彩模式 = CMYK',
          measured: 'Illustrator 文档模式为 RGB',
          what: 'Illustrator 源文件处于 RGB 文档模式。',
          impact: '大面积高饱和色上机后会出现明显暗沉偏色，纯黑文字可能变成四色套黑导致重影。',
          suggestion: '在 AI 中执行「文件 → 文档颜色模式 → CMYK 颜色」，检查纯黑字是否为 C0M0Y0K100 后重新推送复审。'
        }, acks));
      } else {
        items.push(makeItem({
          id: 'color_space',
          title: '色彩空间模式 (Color Space)',
          category: 'color',
          source: 'illustrator-bridge',
          status: 'PASS',
          tier: 'INFO',
          threshold: '文档色彩模式 = CMYK',
          measured: 'Illustrator 文档模式：' + csUpper,
          what: 'Illustrator 文档已处于 CMYK 印刷模式。',
          impact: '符合印刷色彩通道基线。',
          suggestion: '继续核对专色与链接图即可。'
        }, acks));
      }
    } else if (job.hasArtwork) {
      items.push(makeItem({
        id: 'color_space',
        title: '色彩空间模式 (Color Space)',
        category: 'color',
        source: 'pixel-audit',
        status: 'WARN',
        tier: 'HUMAN_CONFIRM',
        threshold: '印刷 CMYK PDF / AI 源文件',
        measured: '纯位图输入（浏览器解码为 sRGB，无法校验源 CMYK 分色）',
        what: '当前导入的是位图/普通图像而非印刷 PDF/AI 源文件。',
        impact: '无法确认黑字单黑通道与嵌入 ICC，直接印刷存在偏色和四色黑风险。',
        suggestion: '可用画布底部「CMYK软打样」目视核查偏色风险；正式下版请向客户索取 CMYK PDF/X-4 源文件。'
      }, acks));
    }

    /* 2. 字体嵌入与文字转曲 */
    if (pdf && pdf.fonts) {
      var unemb = pdf.fonts.unembeddedCount || 0;
      var hasLive = !!pdf.fonts.hasLiveText;
      if (unemb > 0) {
        items.push(makeItem({
          id: 'fonts_outline',
          title: '字体嵌入与文字转曲',
          category: 'typography',
          source: 'pdf-parser',
          status: 'FAIL',
          tier: 'BLOCKER',
          threshold: '0 未嵌入字体（推荐全转曲或全量嵌入）',
          measured: unemb + ' 种字体未嵌入（' + (pdf.fonts.unembedded || []).slice(0, 4).join('、') + '）',
          what: 'PDF 中有 ' + unemb + ' 种字体未嵌入文件：' + (pdf.fonts.unembedded || []).slice(0, 4).join('、') + '。',
          impact: '制版 RIP 缺少对应字库时会自动替换成宋体/默认字体，导致字距错乱、乱码甚至整行缺失，属重大报废事故。',
          suggestion: '退回设计师：在原软件中将文字全部转曲（创建轮廓），或重新按 PDF/X-4 标准完整嵌入字体后重新发稿。',
          evidence: { unembedded: pdf.fonts.unembedded || [], fontCount: pdf.fonts.count }
        }, acks));
      } else if (hasLive) {
        items.push(makeItem({
          id: 'fonts_outline',
          title: '字体嵌入与文字转曲',
          category: 'typography',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '0 活动文字（或印厂认可全嵌入 PDF/X-4）',
          measured: '含活动文字（' + (pdf.fonts.liveTextCharCount || 0) + ' 字，' + (pdf.fonts.count || 0) + ' 种字体均已嵌入）',
          what: '页面存在未转曲的活动文字，但所需 ' + (pdf.fonts.count || 0) + ' 种字体已嵌入 PDF。',
          impact: '现代 PDF/X-4 流程通常可正常解释；但若下游拼版机或老 RIP 需二次编辑，仍建议转曲杜绝字形漂移。',
          suggestion: '按本厂制版规范人工确认放行，或通知设计师转曲后重提。',
          evidence: { fontCount: pdf.fonts.count, liveTextCharCount: pdf.fonts.liveTextCharCount }
        }, acks));
      } else {
        items.push(makeItem({
          id: 'fonts_outline',
          title: '字体嵌入与文字转曲',
          category: 'typography',
          source: 'pdf-parser',
          status: 'PASS',
          tier: 'INFO',
          threshold: '0 未嵌入字体 / 已转曲',
          measured: '0 活动文字（已全部转曲或纯图形）',
          what: '页面无未转曲活动文字，无缺字乱码风险。',
          impact: 'RIP 可按纯矢量轮廓稳定输出。',
          suggestion: '无需改动。'
        }, acks));
      }
    } else if (typeof draftChecks.liveTextCount === 'number') {
      if (draftChecks.liveTextCount > 0) {
        var fontStr = (draftChecks.fonts && draftChecks.fonts.length) ? draftChecks.fonts.slice(0, 4).join('、') : '未知字体';
        items.push(makeItem({
          id: 'fonts_outline',
          title: '字体嵌入与文字转曲',
          category: 'typography',
          source: 'illustrator-bridge',
          status: 'FAIL',
          tier: 'HUMAN_CONFIRM',
          threshold: '0 处活动文字',
          measured: '检出 ' + draftChecks.liveTextCount + ' 处活动文字未转曲（' + fontStr + '）',
          what: 'Illustrator 文档仍有 ' + draftChecks.liveTextCount + ' 处活动文本框未转曲，涉及字体：' + fontStr + '。',
          impact: '跨机打开或直出制版时若缺字库会直接替字乱码。',
          suggestion: '在 AI 中另存副本并执行「全选 → 文字 → 创建轮廓 (Ctrl+Shift+O)」后重新推送复审。',
          evidence: { liveTextCount: draftChecks.liveTextCount, fonts: draftChecks.fonts || [] }
        }, acks));
      } else {
        items.push(makeItem({
          id: 'fonts_outline',
          title: '字体嵌入与文字转曲',
          category: 'typography',
          source: 'illustrator-bridge',
          status: 'PASS',
          tier: 'INFO',
          threshold: '0 处活动文字',
          measured: '0 处活动文字（已全部转曲）',
          what: 'Illustrator 文档内文字已全部转曲。',
          impact: '杜绝缺字跳字风险。',
          suggestion: '无需改动。'
        }, acks));
      }
    } else if (job.hasArtwork) {
      items.push(makeItem({
        id: 'fonts_outline',
        title: '字体嵌入与文字转曲',
        category: 'typography',
        source: 'unverifiable',
        status: 'UNVERIFIED',
        tier: 'HUMAN_CONFIRM',
        threshold: '需 PDF/AI 矢量结构校验',
        measured: '未核验（当前为栅格位图，无法检测字体嵌入）',
        what: 'PNG/JPG 位图不包含字体结构信息，无法自动检测是否缺字或未转曲。',
        impact: '若下版使用其他源文件而未核验字体，仍可能发生缺字事故。',
        suggestion: '请用 20× 显微镜核对小字锐度，并要求提供正式 PDF 复核字体嵌入。'
      }, acks));
    }

    /* 3. 图像有效分辨率 DPI */
    if (pdf && pdf.images) {
      var imgCnt = pdf.images.count || 0;
      var minDpi = pdf.images.minEffectiveDpi;
      var critCnt = pdf.images.criticalLowResCount || 0;
      var lowCnt = pdf.images.lowResCount || 0;
      var firstLow = pdf.images.lowResItems && pdf.images.lowResItems[0];
      if (critCnt > 0) {
        items.push(makeItem({
          id: 'image_dpi',
          title: '图像有效分辨率 (Effective DPI)',
          category: 'resolution',
          source: 'pdf-parser',
          status: 'FAIL',
          tier: 'BLOCKER',
          threshold: '胶印包装 ≥ 300 DPI（底线 ≥ 250 DPI）',
          measured: '最低 ' + minDpi + ' DPI（' + critCnt + ' 张 < 150 DPI 严重模糊）',
          what: 'PDF 中存在 ' + critCnt + ' 张严重低分辨率位图，最低有效分辨率仅 ' + minDpi + ' DPI。',
          impact: '印刷成品会出现肉眼可见马赛克锯齿，文字与产品图边缘发虚，客户大概率拒收。',
          suggestion: '点击本条在画布定位低清图位置，退回设计师替换 300 DPI 高清原图后重出 PDF。',
          locateHint: firstLow && firstLow.bboxNorm ? { type: 'bboxNorm', bboxNorm: firstLow.bboxNorm, label: '低清图 ' + firstLow.effectiveDpi + ' DPI' } : null,
          evidence: { minEffectiveDpi: minDpi, criticalLowResCount: critCnt, lowResCount: lowCnt }
        }, acks));
      } else if (lowCnt > 0) {
        items.push(makeItem({
          id: 'image_dpi',
          title: '图像有效分辨率 (Effective DPI)',
          category: 'resolution',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '胶印包装 ≥ 300 DPI（预警线 250 DPI）',
          measured: '最低 ' + minDpi + ' DPI（' + lowCnt + ' 张处于 150–250 DPI 偏低区）',
          what: '检出 ' + lowCnt + ' 张偏低分辨率图像（最低 ' + minDpi + ' DPI）。',
          impact: '近距离观看精美彩盒细节会偏软；大幅瓦楞纸箱或背景虚化图有时可酌情放行。',
          suggestion: '放大检查该图区域：若为主视觉/产品图请换高清图；若为背景纹理可人工确认放行。',
          locateHint: firstLow && firstLow.bboxNorm ? { type: 'bboxNorm', bboxNorm: firstLow.bboxNorm, label: '偏低分辨率 ' + firstLow.effectiveDpi + ' DPI' } : null,
          evidence: { minEffectiveDpi: minDpi, lowResCount: lowCnt }
        }, acks));
      } else {
        items.push(makeItem({
          id: 'image_dpi',
          title: '图像有效分辨率 (Effective DPI)',
          category: 'resolution',
          source: 'pdf-parser',
          status: 'PASS',
          tier: 'INFO',
          threshold: '有效分辨率 ≥ 250 DPI',
          measured: imgCnt > 0 ? (imgCnt + ' 张位图，最低 ' + minDpi + ' DPI') : '纯矢量页面（0 位图）',
          what: imgCnt > 0 ? '所有内嵌图像分辨率均达到印刷清晰度要求。' : '当前页面为纯矢量图形，无位图锯齿风险。',
          impact: '印刷锐度可靠。',
          suggestion: '无需改动。'
        }, acks));
      }
    } else if (draftChecks.images && typeof draftChecks.images.count === 'number') {
      var aiImg = draftChecks.images;
      if ((aiImg.lowResCount || 0) > 0) {
        items.push(makeItem({
          id: 'image_dpi',
          title: '图像有效分辨率 (Effective DPI)',
          category: 'resolution',
          source: 'illustrator-bridge',
          status: (aiImg.minEffectivePpi && aiImg.minEffectivePpi < 150) ? 'FAIL' : 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '≥ 250 PPI（理想 300 PPI）',
          measured: '最低 ' + aiImg.minEffectivePpi + ' PPI（' + aiImg.lowResCount + ' 张偏低）',
          what: 'Illustrator 文档中检出 ' + aiImg.lowResCount + ' 张低分辨率链接/嵌入图（最低 ' + aiImg.minEffectivePpi + ' PPI）。',
          impact: '成品放大后可能糊边或出现颗粒感。',
          suggestion: '在 AI「链接」面板中替换高清原图，或确认是否为虚化背景后放行。',
          evidence: aiImg
        }, acks));
      } else {
        items.push(makeItem({
          id: 'image_dpi',
          title: '图像有效分辨率 (Effective DPI)',
          category: 'resolution',
          source: 'illustrator-bridge',
          status: 'PASS',
          tier: 'INFO',
          threshold: '≥ 250 PPI',
          measured: aiImg.count > 0 ? (aiImg.count + ' 张图，最低 ' + aiImg.minEffectivePpi + ' PPI') : '无低清链接图',
          what: '文档内图像有效分辨率达标。',
          impact: '无模糊风险。',
          suggestion: '无需改动。'
        }, acks));
      }
    } else if (job.naturalWidth && job.sheetWidthMm && job.sheetWidthMm > 0) {
      var estDpi = Math.round(Math.min(
        job.naturalWidth / (job.sheetWidthMm / 25.4),
        (job.naturalHeight || job.naturalWidth) / ((job.sheetHeightMm || job.sheetWidthMm) / 25.4)
      ));
      var dpiStatus = estDpi < 150 ? 'FAIL' : (estDpi < 250 ? 'WARN' : 'PASS');
      items.push(makeItem({
        id: 'image_dpi',
        title: '整图有效分辨率估算 (Effective DPI)',
        category: 'resolution',
        source: 'pixel-audit',
        status: dpiStatus,
        tier: dpiStatus === 'FAIL' ? 'BLOCKER' : (dpiStatus === 'WARN' ? 'HUMAN_CONFIRM' : 'INFO'),
        threshold: '按当前刀模展开尺寸 ≥ 250 DPI',
        measured: '约 ' + estDpi + ' DPI（' + job.naturalWidth + '×' + job.naturalHeight + 'px @ ' + Math.round(job.sheetWidthMm) + '×' + Math.round(job.sheetHeightMm) + 'mm）',
        what: dpiStatus === 'PASS' ? '位图像素相对于目标展开尺寸足够清晰。' : '当前位图像素对应目标物理展开尺寸仅约 ' + estDpi + ' DPI。',
        impact: dpiStatus === 'PASS' ? '满足印刷输出精度。' : '按该展开尺寸放大印刷会出现发虚锯齿。',
        suggestion: dpiStatus === 'PASS' ? '无需改动。' : '请确认目标盒型尺寸是否正确，或让客户提供更高分辨率原稿。'
      }, acks));
    }

    /* 4. 盒框与四边出血 (TrimBox / BleedBox) */
    if (pdf && pdf.bleed) {
      var bl = pdf.bleed;
      if (!bl.hasExplicitTrimBox) {
        items.push(makeItem({
          id: 'bleed_box',
          title: '成品框与四边出血 (TrimBox / Bleed)',
          category: 'geometry',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '明确 TrimBox 且四边出血 ≥ 3.0 mm',
          measured: 'PDF 未定义 TrimBox（MediaBox ' + pdf.boxes.media.widthMm + '×' + pdf.boxes.media.heightMm + ' mm）',
          what: '该 PDF 缺少标准成品裁切框（TrimBox），系统无法自动分辨哪里是成品边、哪里是出血边。',
          impact: '若客户漏留 3mm 出血，模切摆动 0.5–1mm 时盒边会直接露白边。',
          suggestion: '用 2D 电子卡尺（快捷键 M）实测刀线外延底色是否 ≥ 3mm，或让设计师按 PDF/X-4 带出血框重新导出。',
          evidence: bl
        }, acks));
      } else if (bl.minMm < 2.0) {
        items.push(makeItem({
          id: 'bleed_box',
          title: '成品框与四边出血 (TrimBox / Bleed)',
          category: 'geometry',
          source: 'pdf-parser',
          status: 'FAIL',
          tier: 'BLOCKER',
          threshold: '四边出血均 ≥ 3.0 mm',
          measured: '上 ' + bl.topMm + ' / 下 ' + bl.bottomMm + ' / 左 ' + bl.leftMm + ' / 右 ' + bl.rightMm + ' mm（最小 ' + bl.minMm + ' mm）',
          what: 'PDF 四边出血不足（最小仅 ' + bl.minMm + ' mm，存在零出血或严重缺出血边）。',
          impact: '高速模切机走纸摆动会直接切出难看的白纸边，无法挽救。',
          suggestion: '退回设计师将出血外扩至四边均 ≥ 3.0 mm 并重新带 BleedBox 导出 PDF。',
          evidence: bl
        }, acks));
      } else if (bl.minMm < 3.0) {
        items.push(makeItem({
          id: 'bleed_box',
          title: '成品框与四边出血 (TrimBox / Bleed)',
          category: 'geometry',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '四边出血 ≥ 3.0 mm',
          measured: '最小出血 ' + bl.minMm + ' mm（上 ' + bl.topMm + '/下 ' + bl.bottomMm + '/左 ' + bl.leftMm + '/右 ' + bl.rightMm + ' mm）',
          what: '局部边出血介于 2.0–3.0 mm 之间，略低于标准 3mm。',
          impact: '卡纸精密模切尚可勉强应对，瓦楞或厚板存在露白风险。',
          suggestion: '结合承印纸板与模切机精度人工确认，厚卡/瓦楞建议补足 3–5mm。',
          evidence: bl
        }, acks));
      } else {
        items.push(makeItem({
          id: 'bleed_box',
          title: '成品框与四边出血 (TrimBox / Bleed)',
          category: 'geometry',
          source: 'pdf-parser',
          status: 'PASS',
          tier: 'INFO',
          threshold: '四边出血 ≥ 3.0 mm',
          measured: '四边出血达标（最小 ' + bl.minMm + ' mm）',
          what: 'PDF 具备规范 TrimBox，四边出血均 ≥ 3.0 mm。',
          impact: '可安全吸收模切走纸公差。',
          suggestion: '无需改动。',
          evidence: bl
        }, acks));
      }
    } else if (draftChecks.bleedMm && typeof draftChecks.bleedMm.min === 'number') {
      var aiBl = draftChecks.bleedMm;
      var aiBlSt = aiBl.min < 2.0 ? 'FAIL' : (aiBl.min < 3.0 ? 'WARN' : 'PASS');
      items.push(makeItem({
        id: 'bleed_box',
        title: '文档出血设置 (Document Bleed)',
        category: 'geometry',
        source: 'illustrator-bridge',
        status: aiBlSt,
        tier: aiBlSt === 'FAIL' ? 'BLOCKER' : (aiBlSt === 'WARN' ? 'HUMAN_CONFIRM' : 'INFO'),
        threshold: '四边出血 ≥ 3.0 mm',
        measured: '最小 ' + aiBl.min + ' mm（上 ' + aiBl.top + '/下 ' + aiBl.bottom + '/左 ' + aiBl.left + '/右 ' + aiBl.right + ' mm）',
        what: aiBlSt === 'PASS' ? 'Illustrator 文档出血设置符合 ≥ 3mm 规范。' : 'Illustrator 文档出血不足（最小 ' + aiBl.min + ' mm）。',
        impact: aiBlSt === 'PASS' ? '出血框规范。' : '导片后容易漏出血导致模切露白。',
        suggestion: aiBlSt === 'PASS' ? '请确认底色图形实际延展至出血红线。' : '在 AI「文档设置」中将四边出血设为 3mm，并将底色向外延展。',
        evidence: aiBl
      }, acks));
    } else {
      items.push(makeItem({
        id: 'bleed_box',
        title: '成品框与四边出血 (TrimBox / Bleed)',
        category: 'geometry',
        source: 'unverifiable',
        status: 'UNVERIFIED',
        tier: 'HUMAN_CONFIRM',
        threshold: '四边出血 ≥ 3.0 mm',
        measured: '未核验（无 PDF TrimBox 或 AI 文档出血元数据）',
        what: '当前导入文件不含标准裁切框/出血框元数据。',
        impact: '无法自动确认外扩底色是否够 3mm。',
        suggestion: '请在 2D 画布上用电子卡尺（M）核对刀线外扩图形，人工打勾确认。'
      }, acks));
    }

    /* 5. 纯母版实测最大总墨量 TAC */
    if (px.tac && typeof px.tac.tacPeak === 'number') {
      var peakPct = Math.round(px.tac.tacPeak * 100);
      var limitPct = Math.round((px.tac.tacLimit || 3.0) * 100);
      var tacSt = peakPct > limitPct ? 'FAIL' : (peakPct > 280 ? 'WARN' : 'PASS');
      items.push(makeItem({
        id: 'tac_limit',
        title: '最大总墨量实测 (TAC / TIC)',
        category: 'color',
        source: 'pixel-audit',
        status: tacSt,
        tier: tacSt === 'FAIL' ? 'HUMAN_CONFIRM' : 'INFO',
        threshold: '铜版/白卡纸 ≤ ' + limitPct + '%',
        measured: '母版图稿峰值 ' + peakPct + '%（均值覆盖率 ' + (px.tac.avgCoveragePct != null ? px.tac.avgCoveragePct.toFixed(0) + '%' : '--') + '）',
        what: tacSt === 'PASS'
          ? '图稿有效区域实测四色叠印总墨量峰值处于安全范围。'
          : '图稿深色区实测四色总墨量达 ' + peakPct + '%（高于 ' + (tacSt === 'FAIL' ? limitPct : 280) + '%）。',
        impact: tacSt === 'PASS'
          ? '干燥速度正常，不易背面粘脏。'
          : '印张叠放易粘脏蹭花、慢干拖延后道覆膜与模切周期。',
        suggestion: tacSt === 'PASS'
          ? '可正常下版。'
          : '建议在前端开启「红外 TAC 热力图」检查超墨区块，并在 RIP / Color Workshop 中启用 GCR 300% / 280% 控墨曲线。',
        evidence: px.tac
      }, acks));
    }

    /* 6. FOGRA39 软打样色域损失 ΔE₀₀（原图 vs 软打样，真实物理含义） */
    if (px.gamut && typeof px.gamut.avgDeltaE === 'number') {
      var avgDe = Number(px.gamut.avgDeltaE);
      var maxDe = Number(px.gamut.maxDeltaE || 0);
      var oogPct = Number(px.gamut.outOfGamutPct || 0);
      var gamSt = (oogPct >= 15 || avgDe > 3.0) ? 'FAIL' : ((oogPct >= 3 || avgDe > 1.8) ? 'WARN' : 'PASS');
      items.push(makeItem({
        id: 'gamut_delta_e',
        title: 'FOGRA39 软打样色域损失 (ΔE₀₀)',
        category: 'color',
        source: 'pixel-audit',
        status: gamSt,
        tier: gamSt === 'PASS' ? 'INFO' : 'HUMAN_CONFIRM',
        threshold: '均 ΔE₀₀ ≤ 1.80 · 溢色占比 < 3%',
        measured: '均 ΔE₀₀ ' + avgDe.toFixed(2) + ' · 峰值 ' + maxDe.toFixed(2) + ' · 溢色 ' + oogPct.toFixed(1) + '%',
        what: gamSt === 'PASS'
          ? '源文件与 FOGRA39 四色软打样偏差很小，色彩还原度高。'
          : '源文件有 ' + oogPct.toFixed(1) + '% 的像素在 FOGRA39 四色色域外（均 ΔE₀₀ ' + avgDe.toFixed(2) + '）。',
        impact: gamSt === 'PASS'
          ? '上机印出颜色与屏幕原稿高度接近。'
          : '高亮荧光蓝/绿/橙等区域印出后会明显变暗变灰。',
        suggestion: gamSt === 'PASS'
          ? '无需特别加专色。'
          : '切换画布底部「源文件原色 ⇄ CMYK软打样」对比偏色区，提前向客户打数码样确认或改用专色油墨。',
        evidence: px.gamut
      }, acks));
    }

    /* 7. 刀模拓扑与结构完整性 */
    if (dxf) {
      var dxfSt = dxf.cutCount === 0 ? 'FAIL' : (dxf.danglingEndpoints > 0 ? 'WARN' : 'PASS');
      items.push(makeItem({
        id: 'dieline_topology',
        title: '刀模拓扑与结构闭环 (DXF)',
        category: 'structure',
        source: 'dxf-parser',
        status: dxfSt,
        tier: dxfSt === 'FAIL' ? 'BLOCKER' : (dxfSt === 'WARN' ? 'HUMAN_CONFIRM' : 'INFO'),
        threshold: '含有效 CUT 裁切闭环 + CREASE 折痕',
        measured: 'CUT ' + dxf.cutCount + ' 段 · CREASE ' + dxf.creaseCount + ' 段' +
          (dxf.danglingEndpoints > 0 ? (' · ' + dxf.danglingEndpoints + ' 处未闭合端点') : ' · 外框闭环良好') +
          (dxf.foldableFaces != null ? (' · 识别 ' + dxf.foldableFaces + ' 个可折面') : ''),
        what: dxfSt === 'FAIL'
          ? 'DXF 中未识别出有效裁切刀线（CUT/DIE 层）。'
          : (dxfSt === 'WARN'
            ? '刀模外框存在 ' + dxf.danglingEndpoints + ' 处未完全闭合端点（>0.5mm 缝隙）。'
            : 'DXF 刀线与压痕分层清晰、外框闭环完整。'),
        impact: dxfSt === 'PASS'
          ? '激光割板与 3D 折叠结构一致可靠。'
          : '激光刀模加工可能漏切/连纸，或 3D 折叠面片无法自动识别。',
        suggestion: dxfSt === 'PASS'
          ? '在右侧 3D 视口折叠至 90° 目视核查插舌与图文方向即可。'
          : '检查 DXF 图层命名（CUT / CREASE）并在 CAD 中合并微小断口端点。',
        evidence: dxf
      }, acks));
    } else if (pdf && pdf.color && pdf.color.technicalSpots && pdf.color.technicalSpots.length > 0) {
      items.push(makeItem({
        id: 'dieline_topology',
        title: '刀模专色通道检测',
        category: 'structure',
        source: 'pdf-parser',
        status: 'PASS',
        tier: 'INFO',
        threshold: '含 CutContour / Die 等刀模专色',
        measured: '已检出刀模/工艺专色：' + pdf.color.technicalSpots.join('、'),
        what: 'PDF 中已包含规范的刀模专色通道。',
        impact: '便于印后刀模识别与分版剔除。',
        suggestion: '请确认刀模专色已设为叠印（Overprint），避免把底层图文掏白；如需 3D 精确任意盒型折叠可额外拖入 DXF。'
      }, acks));
    } else {
      items.push(makeItem({
        id: 'dieline_topology',
        title: '刀模拓扑与结构校验',
        category: 'structure',
        source: 'unverifiable',
        status: 'UNVERIFIED',
        tier: 'HUMAN_CONFIRM',
        threshold: '导入真实 DXF 或含刀模专色 PDF',
        measured: '未导入外部 DXF（当前使用参考盒型预览）',
        what: '尚未导入真实 CAD DXF 刀模，且 PDF 未检出刀模专色层。',
        impact: '无法自动校验激光割板闭环与实际结构折痕位置。',
        suggestion: '拖入客户或结构师提供的 .dxf 刀模文件（或由 Illustrator 推送刀线层）即可解锁真实刀模与任意 3D 折叠复核。'
      }, acks));
    }

    /* 8. 专色通道与 Color Workshop 工艺护照门禁 */
    var printSpots = [];
    if (pdf && pdf.color && Array.isArray(pdf.color.printSpots)) {
      printSpots = printSpots.concat(pdf.color.printSpots);
    }
    if (draftChecks.spotSwatches && Array.isArray(draftChecks.spotSwatches)) {
      for (var si = 0; si < draftChecks.spotSwatches.length; si++) {
        var sp = draftChecks.spotSwatches[si];
        if (sp && printSpots.indexOf(sp) === -1 && !/(cut|die|crease|fold|刀|压痕)/i.test(sp)) {
          printSpots.push(sp);
        }
      }
    }
    if (ws && ws.checked) {
      var wsFail = !ws.passed || (ws.outOfGamutCount || 0) > 0;
      items.push(makeItem({
        id: 'spot_and_passport',
        title: '专色色域与 Color Workshop 工艺护照',
        category: 'color',
        source: 'workshop-bridge',
        status: wsFail ? 'FAIL' : 'PASS',
        tier: wsFail ? 'HUMAN_CONFIRM' : 'INFO',
        threshold: '工艺护照匹配 & 专色 ΔE₀₀ 在工艺允收内',
        measured: (ws.processName || '已绑定工艺') + (ws.passportHash ? (' · #' + String(ws.passportHash).slice(0, 8)) : '') + (ws.summaryText ? (' · ' + ws.summaryText) : ''),
        what: wsFail ? 'Color Workshop 门禁检出专色超色域或工艺护照不匹配。' : '已通过 Color Workshop 工艺护照与专色色域核验。',
        impact: wsFail ? '强行四色模拟将导致品牌专色严重偏色或跨机标准失控。' : '本审稿放行单已绑定不可变 ICC 工艺指纹，可溯源上机。',
        suggestion: wsFail ? '按 Color Workshop 建议加开专色版或重新确认目标印刷工艺。' : '导出机读放行 JSON 时将自动附带该工艺护照指纹。',
        evidence: ws
      }, acks));
    } else if (printSpots.length > 0) {
      items.push(makeItem({
        id: 'spot_and_passport',
        title: '专色通道核验 (Spot Colors)',
        category: 'color',
        source: pdf ? 'pdf-parser' : 'illustrator-bridge',
        status: 'WARN',
        tier: 'HUMAN_CONFIRM',
        threshold: '确认开专色版或经 Color Workshop 验四色模拟 ΔE',
        measured: '检出 ' + printSpots.length + ' 个印刷专色：' + printSpots.slice(0, 5).join('、'),
        what: '文件包含 ' + printSpots.length + ' 个印刷专色通道，尚未校验是实开专色版还是四色模拟。',
        impact: '若未与业务/客户确认专色印法，容易漏开专色版或四色转色后色差超标。',
        suggestion: '在「审稿裁决 / 出单 → 工艺护照」中连接 Color Workshop 一键核验各专色 ΔE₀₀，或人工确认实开专色版。',
        evidence: { printSpots: printSpots }
      }, acks));
    }

    /* 9. 叠印与透明风险 */
    if (pdf && pdf.graphics) {
      var hasTrans = !!pdf.graphics.hasTransparency;
      var hasOp = !!pdf.graphics.hasOverprint;
      var hasPdfx = !!(pdf.pdfx && pdf.pdfx.pdfxVersion);
      if (hasTrans && !hasPdfx) {
        items.push(makeItem({
          id: 'overprint_transparency',
          title: '透明对象与叠印属性 (Transparency / Overprint)',
          category: 'process',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '透明稿件建议 PDF/X-4；纯黑/刀线须设叠印',
          measured: '含透明对象（未声明 PDF/X）· 叠印指令：' + (hasOp ? '已检出' : '未检出'),
          what: '页面含透明/混合模式对象且非标准 PDF/X 文件' + (!hasOp ? '，且未检出叠印指令。' : '。'),
          impact: '旧版 RIP 拼合透明对象可能出现阴影黑框或白线缝隙；纯黑小字未叠印易套印露白。',
          suggestion: '使用 20× 显微镜与单色分版预览复查透明阴影与纯黑小字，建议要求按 PDF/X-4 输出。',
          evidence: pdf.graphics
        }, acks));
      } else if (!hasOp) {
        items.push(makeItem({
          id: 'overprint_transparency',
          title: '叠印属性检查 (Overprint)',
          category: 'process',
          source: 'pdf-parser',
          status: 'WARN',
          tier: 'HUMAN_CONFIRM',
          threshold: '纯黑小字 / 刀线应设置叠印 (OP/op)',
          measured: '未检出页面叠印指令（OP/op = false）',
          what: 'PDF 资源中未检出显式叠印指令。',
          impact: '若纯黑小字、条码或刀模线未在印前 RIP 强制黑叠印，套印偏差会导致露白边。',
          suggestion: '切换左侧「分色与检视 → 单色版」检查底色版是否被黑字/刀线掏空，确认 RIP 黑叠印规则已开启后打勾放行。',
          evidence: pdf.graphics
        }, acks));
      } else {
        items.push(makeItem({
          id: 'overprint_transparency',
          title: '叠印与透明属性 (Transparency / Overprint)',
          category: 'process',
          source: 'pdf-parser',
          status: 'PASS',
          tier: 'INFO',
          threshold: '含规范叠印指令且透明受控',
          measured: '已检出叠印指令 (OP/op)' + (hasPdfx ? (' · ' + pdf.pdfx.pdfxVersion) : ''),
          what: '页面已包含叠印属性。',
          impact: '降低套印露白风险。',
          suggestion: '可在分色单版视图中快速复核白色对象是否误开叠印。',
          evidence: pdf.graphics
        }, acks));
      }
    } else if (draftChecks.dielineOverprintIssue) {
      items.push(makeItem({
        id: 'overprint_transparency',
        title: '刀线叠印属性检查',
        category: 'process',
        source: 'illustrator-bridge',
        status: 'WARN',
        tier: 'HUMAN_CONFIRM',
        threshold: '刀线描边必须勾选叠印',
        measured: '检出 ' + draftChecks.dielineOverprintIssue + ' 条刀线未开启描边叠印',
        what: 'Illustrator 刀线图层中存在未设描边叠印的路径。',
        impact: '制版若未隐藏刀线层，非叠印刀线会把底色图稿掏出细白缝。',
        suggestion: '在 AI「属性」面板中将刀线描边勾选「叠印描边」，或出片时隐藏刀线层。'
      }, acks));
    } else {
      items.push(makeItem({
        id: 'overprint_transparency',
        title: '纯黑叠印与粘口除墨核查',
        category: 'process',
        source: 'unverifiable',
        status: 'UNVERIFIED',
        tier: 'HUMAN_CONFIRM',
        threshold: '纯黑小字叠印 & 糊口 0% 墨量',
        measured: '位图无法自动解析矢量叠印与粘口区，需人工目视核查',
        what: '当前导入方式不含 PDF 矢量叠印状态。',
        impact: '糊口残墨易崩盒、黑字镂空易露白。',
        suggestion: '结合右侧 3D 折叠视图与单色 K 版目视确认后人工打勾。'
      }, acks));
    }

    return summarizeAudit('REAL_JOB', items, ctx);
  }

  /* ------------------------------------------------------------------
   * DEMO_SANDBOX 教学演示模式（显式标识 demo-sandbox，绝不冒充真值）
   * ------------------------------------------------------------------ */
  function evaluateDemoSandbox(ctx) {
    var d = ctx.demoFlags || {};
    var px = ctx.pixelAudit || {};
    var qz = ctx.barcodeAudit || null;
    var acks = ctx.manualAcks || {};
    var items = [];

    items.push(makeItem({
      id: 'color_space',
      title: '色彩空间模式 (Color Space)',
      category: 'color',
      source: 'demo-sandbox',
      status: d.isRgbFixed ? 'PASS' : 'FAIL',
      tier: 'HUMAN_CONFIRM',
      threshold: 'CMYK FOGRA39 / 无 RGB',
      measured: d.isRgbFixed ? '[演示] 已转 CMYK' : '[演示] 模拟 1 处 RGB 图像资产',
      what: d.isRgbFixed ? '演示样张已模拟转为 CMYK。' : '演示样张模拟存在 RGB 图像资产。',
      impact: '直接制版易引发大面积偏色。',
      suggestion: '本项为教学演示开关，真实文件请点击顶栏「导入文件」进行真值体检。',
      locateHint: { type: 'defectKey', defectKey: 'rgb' }
    }, acks));

    items.push(makeItem({
      id: 'overprint_black',
      title: '纯黑直压 (Overprint K100)',
      category: 'process',
      source: 'demo-sandbox',
      status: d.isOverprintBlack ? 'PASS' : 'WARN',
      tier: 'SAFE_FIX',
      threshold: 'K100 强制 Overprint',
      measured: d.isOverprintBlack ? '[演示] 叠印直压已开启' : '[演示] 模拟 16 处 K100 镂空露白',
      what: d.isOverprintBlack ? '演示样张纯黑已设为直压。' : '演示样张模拟小字与条码镂空掏色。',
      impact: '套印微偏移 0.2mm 即出现白边。',
      suggestion: '开启纯黑直压观察 20× 显微镜对比。',
      locateHint: { type: 'defectKey', defectKey: 'overprint' }
    }, acks));

    var tacPeakPct = (px.tac && typeof px.tac.tacPeak === 'number') ? Math.round(px.tac.tacPeak * 100) : (d.isTacFixed ? 260 : 340);
    var tacLimitPct = d.isTacFixed ? 280 : 300;
    var tacOver = !d.isTacFixed && tacPeakPct > 300;
    items.push(makeItem({
      id: 'tac_limit',
      title: '最大总墨量限制 (TAC / TIC)',
      category: 'color',
      source: px.tac ? 'pixel-audit' : 'demo-sandbox',
      status: tacOver ? 'FAIL' : 'PASS',
      tier: 'SAFE_FIX',
      threshold: '≤ ' + tacLimitPct + '%',
      measured: '母版实测峰值 ' + tacPeakPct + '% / 限额 ' + tacLimitPct + '%',
      what: tacOver ? '暗部总墨量超限。' : '总墨量处于可控范围。',
      impact: tacOver ? '背面粘脏慢干。' : '干燥正常。',
      suggestion: tacOver ? '启用 UCR/GCR 控墨曲线。' : '保持当前分色参数。',
      locateHint: { type: 'defectKey', defectKey: 'tac' }
    }, acks));

    items.push(makeItem({
      id: 'fonts_outline',
      title: '文字转曲与字体嵌入',
      category: 'typography',
      source: 'demo-sandbox',
      status: d.isOutlined ? 'PASS' : 'FAIL',
      tier: 'HUMAN_CONFIRM',
      threshold: '0 活动文字',
      measured: d.isOutlined ? '[演示] 全文档已转曲' : '[演示] 模拟 4 处活动文本未转曲',
      what: d.isOutlined ? '演示文本已转曲。' : '演示样张模拟存在未转曲文字。',
      impact: 'RIP 缺字库会乱码替字。',
      suggestion: '正式审稿请拖入真实 PDF 或从 Illustrator 推送。',
      locateHint: { type: 'defectKey', defectKey: 'outline' }
    }, acks));

    items.push(makeItem({
      id: 'glue_tab',
      title: '糊盒粘口除墨 (Glue Tab)',
      category: 'structure',
      source: 'demo-sandbox',
      status: d.isGlueCleaned ? 'PASS' : 'FAIL',
      tier: 'SAFE_FIX',
      threshold: '粘胶位 15mm 0% 墨量',
      measured: d.isGlueCleaned ? '[演示] 粘胶区已脱墨留白' : '[演示] 模拟粘口残留底色油墨',
      what: d.isGlueCleaned ? '演示糊口已脱墨。' : '演示糊口模拟残留油墨光油。',
      impact: '后道糊盒粘合力不足易开胶崩盒。',
      suggestion: '开启脱墨留白对比效果。',
      locateHint: { type: 'defectKey', defectKey: 'glue' }
    }, acks));

    if (qz && qz.left) {
      items.push(makeItem({
        id: 'barcode_gs1',
        title: 'GS1 条码静区与 BWR 补偿',
        category: 'geometry',
        source: 'barcode-engine',
        status: qz.compliant ? 'PASS' : 'WARN',
        tier: 'HUMAN_CONFIRM',
        threshold: '静区 ≥ ' + qz.left.minRequiredMm.toFixed(2) + ' mm',
        measured: '静区 ' + qz.left.actualMm.toFixed(2) + ' mm | BWR ' + Number(d.bwrMm || 0.025).toFixed(3) + ' mm',
        what: qz.compliant ? '条码左右静区宽度达标。' : '条码静区宽度不足。',
        impact: qz.compliant ? '商超扫码可靠。' : '收银与仓库扫描枪易拒识。',
        suggestion: qz.compliant ? '无需修改。' : '扩大条码四周留白静区。'
      }, acks));
    }

    return summarizeAudit('DEMO_SANDBOX', items, ctx);
  }

  function summarizeAudit(workMode, items, ctx) {
    var counts = {
      total: items.length,
      passed: 0,
      warnings: 0,
      failed: 0,
      blockers: 0,
      unverified: 0,
      acknowledged: 0,
      pendingConfirm: 0
    };

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.status === 'PASS') counts.passed++;
      else if (it.status === 'WARN') counts.warnings++;
      else if (it.status === 'FAIL') {
        counts.failed++;
        if (it.tier === 'BLOCKER') counts.blockers++;
      } else if (it.status === 'UNVERIFIED') {
        counts.unverified++;
      }
      if (it.manualAck && it.manualAck.acknowledged) counts.acknowledged++;
      if ((it.status === 'FAIL' || it.status === 'WARN' || it.status === 'UNVERIFIED') &&
          !(it.manualAck && it.manualAck.acknowledged)) {
        counts.pendingConfirm++;
      }
    }

    /* 仅在“可评估项”上算通过率，绝不把 UNVERIFIED 当作通过刷高分 */
    var verifiable = counts.passed + counts.warnings + counts.failed;
    var score = verifiable > 0
      ? Math.round(((counts.passed * 1.0 + counts.warnings * 0.5) / verifiable) * 100)
      : null;

    var recommendedDecision = 'APPROVE';
    if (counts.blockers > 0 || counts.failed > 0) {
      recommendedDecision = counts.pendingConfirm > 0 ? 'REJECT' : 'CONDITIONAL_APPROVE';
    } else if (counts.warnings > 0 || counts.unverified > 0) {
      recommendedDecision = counts.pendingConfirm > 0 ? 'PENDING' : 'CONDITIONAL_APPROVE';
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      workMode: workMode,
      generatedAt: new Date().toISOString(),
      job: Object.assign({
        name: workMode === 'DEMO_SANDBOX' ? '内置教学演示样张' : '未命名工件',
        sha256: null,
        sourceType: workMode === 'DEMO_SANDBOX' ? 'sandbox' : 'local',
        widthMm: null,
        heightMm: null,
        pageIndex: 0,
        pageCount: 1
      }, ctx.jobMeta || {}),
      counts: counts,
      score: score,
      recommendedDecision: recommendedDecision,
      items: items
    };
  }

  function evaluateJob(ctx) {
    var input = ctx || {};
    var mode = input.workMode || 'EMPTY';
    if (mode === 'EMPTY') {
      return {
        schemaVersion: SCHEMA_VERSION,
        workMode: 'EMPTY',
        generatedAt: new Date().toISOString(),
        job: null,
        counts: { total: 0, passed: 0, warnings: 0, failed: 0, blockers: 0, unverified: 0, acknowledged: 0, pendingConfirm: 0 },
        score: null,
        recommendedDecision: 'PENDING',
        items: []
      };
    }
    if (mode === 'DEMO_SANDBOX') return evaluateDemoSandbox(input);
    return evaluateRealJob(input);
  }

  /* ------------------------------------------------------------------
   * 交付产物 1：一键复制给客户 / 设计师的微信/企微纯文本退改/审稿清单
   * ------------------------------------------------------------------ */
  function buildClientRejectText(report, decisionMeta) {
    if (!report || !Array.isArray(report.items)) return '暂无审稿数据。';
    var dm = decisionMeta || {};
    var decCode = dm.decision || report.recommendedDecision || 'PENDING';
    var job = report.job || {};
    var lines = [];
    lines.push('【PrintGuard 印前审稿反馈单】');
    lines.push('文件：' + (job.name || '未命名工件') + (job.widthMm && job.heightMm ? ('（' + job.widthMm + ' × ' + job.heightMm + ' mm）') : ''));
    if (job.sha256) lines.push('文件指纹(SHA-256)：' + String(job.sha256).slice(0, 16));
    lines.push('审稿结论：' + (DECISION_LABELS[decCode] || decCode));
    if (dm.operatorNote) lines.push('审稿人备注：' + dm.operatorNote);

    var issues = report.items.filter(function (it) { return it.status === 'FAIL' || it.status === 'WARN'; });
    var unverified = report.items.filter(function (it) { return it.status === 'UNVERIFIED'; });

    if (!issues.length) {
      lines.push('');
      lines.push('✓ 未检出阻断或警告类印前缺陷。');
    } else {
      lines.push('');
      lines.push('需要修改 / 确认的问题（共 ' + issues.length + ' 项）：');
      for (var i = 0; i < issues.length; i++) {
        var it = issues[i];
        var tag = it.status === 'FAIL' ? '[阻断必改]' : '[需确认]';
        var ackTxt = (it.manualAck && it.manualAck.acknowledged) ? ('（已人工确认' + (it.manualAck.note ? '：' + it.manualAck.note : '') + '）') : '';
        lines.push((i + 1) + '. ' + tag + ' ' + it.title + ackTxt);
        lines.push('   实测：' + it.measured);
        lines.push('   风险：' + it.impact);
        lines.push('   建议：' + it.suggestion);
      }
    }

    if (unverified.length) {
      lines.push('');
      lines.push('以下 ' + unverified.length + ' 项因当前文件格式限制需人工复核：');
      for (var j = 0; j < unverified.length; j++) {
        lines.push('- ' + unverified[j].title + '：' + unverified[j].measured);
      }
    }
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------
   * 交付产物 2：单页离线自包含 HTML 审稿退改单 / 放行单（可打印 PDF / 发客户）
   * ------------------------------------------------------------------ */
  function buildStandaloneHtmlReport(report, decisionMeta, snapshots) {
    var r = report || evaluateJob({ workMode: 'EMPTY' });
    var dm = decisionMeta || {};
    var snap = snapshots || {};
    var job = r.job || {};
    var decCode = dm.decision || r.recommendedDecision || 'PENDING';
    var decColor = decCode === 'APPROVE' ? '#047857' : (decCode === 'REJECT' ? '#be123c' : '#b45309');

    var rowsHtml = (r.items || []).map(function (it) {
      var stColor = it.status === 'PASS' ? '#047857' : (it.status === 'FAIL' ? '#be123c' : (it.status === 'WARN' ? '#b45309' : '#475569'));
      var ackHtml = (it.manualAck && it.manualAck.acknowledged)
        ? '<div style="margin-top:4px;color:#0369a1;font-size:11px;">✓ 人工已核验' + (it.manualAck.note ? ('：' + escHtml(it.manualAck.note)) : '') + '</div>'
        : '';
      return '<tr>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">' + escHtml(it.title) +
          '<div style="font-size:11px;font-weight:400;color:#64748b;">来源：' + escHtml(it.sourceLabel) + '</div></td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:Consolas,monospace;font-size:12px;color:#334155;">' + escHtml(it.measured) + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:' + stColor + ';white-space:nowrap;">' + escHtml(it.status) + '</td>' +
        '<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#334155;line-height:1.5;">' +
          '<div>' + escHtml(it.what) + '</div>' +
          '<div style="color:#64748b;">建议：' + escHtml(it.suggestion) + '</div>' + ackHtml + '</td>' +
      '</tr>';
    }).join('');

    var shotsHtml = '';
    if (snap.shot2d || snap.shot3d) {
      shotsHtml = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin:16px 0;">' +
        (snap.shot2d ? '<div style="border:1px solid #cbd5e1;border-radius:10px;padding:10px;background:#f8fafc;"><div style="font-size:12px;font-weight:600;margin-bottom:6px;color:#334155;">2D 印前审稿视图快照</div><img src="' + escHtml(snap.shot2d) + '" style="width:100%;height:auto;border-radius:6px;display:block;"/></div>' : '') +
        (snap.shot3d ? '<div style="border:1px solid #cbd5e1;border-radius:10px;padding:10px;background:#f8fafc;"><div style="font-size:12px;font-weight:600;margin-bottom:6px;color:#334155;">3D 折叠方向复核快照</div><img src="' + escHtml(snap.shot3d) + '" style="width:100%;height:auto;border-radius:6px;display:block;"/></div>' : '') +
      '</div>';
    }

    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>PrintGuard 印前审稿单 - ' + escHtml(job.name || '工件') + '</title>' +
      '<style>body{font-family:-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:24px;}' +
      '.sheet{max-width:960px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:14px;padding:28px;box-shadow:0 10px 30px rgba(15,23,42,.08);}' +
      '@media print{body{background:#fff;padding:0;}.sheet{border:none;box-shadow:none;padding:0;}}</style></head><body><div class="sheet">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:14px;gap:16px;">' +
        '<div><div style="font-size:11px;letter-spacing:1.2px;color:#0284c7;font-weight:700;">PRINTGUARD PRO · 生产级印前审稿单</div>' +
        '<h1 style="margin:4px 0 6px;font-size:20px;">' + escHtml(job.name || '未命名工件') + '</h1>' +
        '<div style="font-size:12px;color:#475569;font-family:Consolas,monospace;">模式：' + escHtml(r.workMode) +
          (job.widthMm && job.heightMm ? (' · 尺寸：' + job.widthMm + '×' + job.heightMm + ' mm') : '') +
          (job.sha256 ? (' · SHA-256：' + escHtml(String(job.sha256).slice(0, 16))) : '') +
          ' · 时间：' + escHtml(r.generatedAt) + '</div></div>' +
        '<div style="text-align:right;"><div style="display:inline-block;padding:6px 12px;border-radius:8px;border:1.5px solid ' + decColor + ';color:' + decColor + ';font-weight:700;font-size:13px;">' + escHtml(DECISION_LABELS[decCode] || decCode) + '</div>' +
        (dm.operatorName ? ('<div style="font-size:12px;color:#475569;margin-top:6px;">审稿人：' + escHtml(dm.operatorName) + '</div>') : '') +
        '</div></div>' +
      (dm.operatorNote ? ('<div style="margin-top:14px;padding:10px 14px;border-radius:8px;background:#fffbeb;border:1px solid #fde68a;font-size:13px;color:#78350f;"><strong>审稿批注：</strong>' + escHtml(dm.operatorNote) + '</div>') : '') +
      shotsHtml +
      '<table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;"><thead><tr style="background:#f8fafc;text-align:left;color:#475569;font-size:12px;">' +
        '<th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">体检项目与真值来源</th>' +
        '<th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">检测实测</th>' +
        '<th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">状态</th>' +
        '<th style="padding:8px 10px;border-bottom:1px solid #cbd5e1;">风险与处置建议</th>' +
      '</tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<div style="margin-top:18px;font-size:11px;color:#64748b;display:flex;justify-content:space-between;"><span>本单据由 PrintGuard Pro 本地真值体检引擎生成，所有项均标注真实检测来源。</span><span>Schema v' + SCHEMA_VERSION + '</span></div>' +
      '</div></body></html>';
  }

  /* ------------------------------------------------------------------
   * 交付产物 3：机读放行单 JSON（供 color-workshop 门禁 & PrintOps 消费）
   * ------------------------------------------------------------------ */
  function buildSignoffJson(report, decisionMeta, extra) {
    var r = report || evaluateJob({ workMode: 'EMPTY' });
    var dm = decisionMeta || {};
    var ex = extra || {};
    var payload = {
      schema_version: SCHEMA_VERSION,
      application: 'PrintGuard Pro Prepress Review Workbench',
      work_mode: r.workMode,
      timestamp: r.generatedAt,
      file_fingerprint: {
        name: r.job ? r.job.name : null,
        sha256: r.job ? r.job.sha256 : null,
        source_type: r.job ? r.job.sourceType : null,
        width_mm: r.job ? r.job.widthMm : null,
        height_mm: r.job ? r.job.heightMm : null,
        page_index: r.job ? r.job.pageIndex : 0,
        page_count: r.job ? r.job.pageCount : 1
      },
      operator_decision: {
        status: dm.decision || r.recommendedDecision || 'PENDING',
        recommended: r.recommendedDecision,
        operator_name: dm.operatorName || '',
        operator_note: dm.operatorNote || '',
        decided_at: dm.decidedAt || r.generatedAt
      },
      summary: r.counts,
      score: r.score,
      audit_items: r.items
    };
    if (ex.cip3InkSummary) payload.cip3_ink_summary = ex.cip3InkSummary;
    if (ex.legacyPreflightAudit) payload.preflight_audit = ex.legacyPreflightAudit;
    if (ex.processPassport) payload.process_passport = ex.processPassport;
    if (Array.isArray(ex.spotColors) && ex.spotColors.length) payload.spot_colors = ex.spotColors;
    return payload;
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    SOURCE_LABELS: SOURCE_LABELS,
    DECISION_LABELS: DECISION_LABELS,
    analyzeDxfTopology: analyzeDxfTopology,
    evaluateJob: evaluateJob,
    buildClientRejectText: buildClientRejectText,
    buildStandaloneHtmlReport: buildStandaloneHtmlReport,
    buildSignoffJson: buildSignoffJson
  };
});

/* --------------------------------------------------------------------
 * Node.js 内置单元测试（node js/app-audit.js）
 * -------------------------------------------------------------------- */
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  (function runSelfTests() {
    var Audit = module.exports;
    function assert(cond, msg) {
      if (!cond) { console.error('[FAIL]', msg); process.exit(1); }
    }

    // 1. EMPTY 模式绝不产生假缺陷或假满分
    var emptyRes = Audit.evaluateJob({ workMode: 'EMPTY' });
    assert(emptyRes.items.length === 0 && emptyRes.score === null, 'EMPTY mode must have 0 items and null score');

    // 2. REAL_JOB + 真实缺陷 PDF：精确检出缺出血、未嵌入字体、低清 DPI、RGB、专色，零演示污染
    var pdfRes = Audit.evaluateJob({
      workMode: 'REAL_JOB',
      jobMeta: { name: 'customer_box.pdf', sha256: 'abcdef0123456789abcdef0123456789', widthMm: 300, heightMm: 200, hasArtwork: true },
      pdfInspection: {
        boxes: { media: { widthMm: 300, heightMm: 200 } },
        bleed: { hasExplicitTrimBox: true, topMm: 3, bottomMm: 3, leftMm: 0, rightMm: 3, minMm: 0 },
        pdfx: { pdfxVersion: null, outputIntent: null },
        fonts: { count: 1, unembeddedCount: 1, unembedded: ['Helvetica'], hasLiveText: true, liveTextCharCount: 24 },
        images: { count: 1, minEffectiveDpi: 100, lowResCount: 1, criticalLowResCount: 1, rgbCount: 1, lowResItems: [{ effectiveDpi: 100, bboxNorm: [0.1, 0.2, 0.4, 0.5] }], rgbItems: [{ bboxNorm: [0.1, 0.2, 0.4, 0.5] }] },
        color: { hasRgbObjects: true, hasRgbVectors: false, technicalSpots: ['CutContour'], printSpots: ['PANTONE 485 C'] },
        graphics: { hasOverprint: false, hasTransparency: true }
      },
      pixelAudit: {
        tac: { tacPeak: 3.25, tacLimit: 3.0, avgCoveragePct: 48 },
        gamut: { avgDeltaE: 2.4, maxDeltaE: 7.1, outOfGamutPct: 9.5 }
      }
    });
    var byId = {};
    pdfRes.items.forEach(function (it) { byId[it.id] = it; });
    assert(byId.color_space.status === 'FAIL' && byId.color_space.source === 'pdf-parser', 'RGB PDF should FAIL from pdf-parser');
    assert(byId.fonts_outline.status === 'FAIL' && byId.fonts_outline.tier === 'BLOCKER', 'Unembedded font must be BLOCKER');
    assert(byId.image_dpi.status === 'FAIL' && byId.image_dpi.locateHint.bboxNorm.length === 4, '100 DPI image must FAIL with bboxNorm');
    assert(byId.bleed_box.status === 'FAIL' && byId.bleed_box.tier === 'BLOCKER', '0mm left bleed must be BLOCKER');
    assert(byId.tac_limit.status === 'FAIL', '325% TAC must FAIL');
    assert(byId.gamut_delta_e.status === 'WARN', '9.5% OOG must WARN');
    assert(byId.dieline_topology.status === 'PASS', 'CutContour spot should be recognized');
    assert(byId.spot_and_passport.status === 'WARN', 'Unchecked Pantone spot must WARN');
    assert(pdfRes.recommendedDecision === 'REJECT', 'Blockers must recommend REJECT');
    assert(pdfRes.items.every(function (it) { return it.source !== 'demo-sandbox'; }), 'REAL_JOB must never contain demo-sandbox items');

    // 3. REAL_JOB + 纯 PNG 位图：诚实降级（绝不伪造“已转曲 PASS”或“4 处活动文字”）
    var pngRes = Audit.evaluateJob({
      workMode: 'REAL_JOB',
      jobMeta: { name: 'rough_art.png', hasArtwork: true, naturalWidth: 3000, naturalHeight: 2000, sheetWidthMm: 250, sheetHeightMm: 166 },
      pixelAudit: { tac: { tacPeak: 2.4, tacLimit: 3.0 }, gamut: { avgDeltaE: 0.8, maxDeltaE: 2.1, outOfGamutPct: 0.4 } }
    });
    var pngMap = {};
    pngRes.items.forEach(function (it) { pngMap[it.id] = it; });
    assert(pngMap.fonts_outline.status === 'UNVERIFIED', 'Pure PNG fonts must be UNVERIFIED, never fake PASS/FAIL');
    assert(pngMap.bleed_box.status === 'UNVERIFIED', 'Pure PNG bleed must be UNVERIFIED');
    assert(pngMap.image_dpi.status === 'PASS', '3000px @ 250mm (~305 DPI) should PASS');

    // 4. DXF 拓扑真实校验：检出悬空端点 vs 闭合外框
    var openDxf = Audit.analyzeDxfTopology({
      entities: [
        { type: 'LINE', classification: 'cut', x1: 0, y1: 0, x2: 100, y2: 0 },
        { type: 'LINE', classification: 'cut', x1: 100, y1: 0, x2: 100, y2: 50 }
      ]
    });
    assert(openDxf.cutCount === 2 && openDxf.danglingEndpoints === 2, 'Open L-shape must report 2 dangling endpoints');
    var closedDxf = Audit.analyzeDxfTopology({
      entities: [{ type: 'LWPOLYLINE', classification: 'cut', closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }] }]
    });
    assert(closedDxf.cutCount === 1 && closedDxf.danglingEndpoints === 0, 'Closed polyline must have 0 dangling endpoints');

    // 5. 交付产物：人话退改单 + HTML 审稿单 + 放行 JSON
    var txt = Audit.buildClientRejectText(pdfRes, { decision: 'REJECT', operatorNote: '请优先补足左侧 3mm 出血' });
    assert(txt.indexOf('customer_box.pdf') !== -1 && txt.indexOf('abcdef0123456789') !== -1 && txt.indexOf('[阻断必改]') !== -1, 'Reject text must include filename, hash, and blocker tags');
    var html = Audit.buildStandaloneHtmlReport(pdfRes, { decision: 'REJECT', operatorName: '张工' }, { shot2d: 'data:image/png;base64,AA==' });
    assert(html.indexOf('<!DOCTYPE html>') === 0 && html.indexOf('张工') !== -1 && html.indexOf('data:image/png;base64,AA==') !== -1, 'HTML report must be standalone with screenshot');
    var jsOut = Audit.buildSignoffJson(pdfRes, { decision: 'REJECT' }, { cip3InkSummary: { avgC: 25, avgM: 18, avgY: 12, avgK: 30 } });
    assert(jsOut.file_fingerprint.sha256 === 'abcdef0123456789abcdef0123456789' && jsOut.cip3_ink_summary.avgK === 30, 'Signoff JSON must carry sha256 and CIP3 summary');

    console.log('js/app-audit.js: all 5 production truth audit test suites passed.');
  })();
}
