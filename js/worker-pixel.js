/* ====================================================================
 * PrintGuard Pro · Pixel Processing Web Worker (js/worker-pixel.js)
 * --------------------------------------------------------------------
 * 将高分辨率 PDF/图稿的 FOGRA39 软打样像素转换、色域 ΔE₀₀ 统计与
 * 32 墨区四色覆盖率计算移出主线程，避免大图导入或切换软打样时 UI 卡顿。
 * file:// 协议下若浏览器限制 Worker 创建，主线程会自动无感降级。
 * ==================================================================== */
'use strict';

try {
  importScripts('../modules/module_ciede2000.js');
} catch (err) {
  /* 降级：无模块时走内置近似 CMYK 转换 */
}

function approxRgbToCmyk(r, g, b, gcr) {
  var rf = r / 255, gf = g / 255, bf = b / 255;
  var c0 = 1 - rf, m0 = 1 - gf, y0 = 1 - bf;
  var kRaw = Math.min(c0, m0, y0);
  var k = Math.min(1, kRaw * gcr);
  var rem = kRaw * gcr;
  var c = Math.max(0, c0 - rem);
  var m = Math.max(0, m0 - rem);
  var y = Math.max(0, y0 - rem);
  return { c: c, m: m, y: y, k: k, tac: c + m + y + k };
}

self.onmessage = function (ev) {
  var msg = ev.data || {};
  var id = msg.id;
  try {
    if (msg.type === 'soft_proof') {
      var width = msg.width | 0;
      var height = msg.height | 0;
      var data = new Uint8ClampedArray(msg.buffer);
      var hasEngine = (typeof self.PrintGuardColor !== 'undefined' &&
        typeof self.PrintGuardColor.srgbToCmyk === 'function' &&
        typeof self.PrintGuardColor.cmykToSrgb === 'function');
      var gcr = typeof msg.gcr === 'number' ? msg.gcr : 0.65;
      var limitTac = !!msg.isTacFixed;

      var sampleCount = 0, deSum = 0, maxDeltaE = 0, oogCount = 0;
      var stepSample = Math.max(1, Math.floor((width * height) / 1600));

      for (var i = 0, pxIdx = 0; i < data.length; i += 4, pxIdx++) {
        if (data[i + 3] < 8) continue;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var pr = r, pg = g, pb = b;
        if (hasEngine) {
          var cmyk = self.PrintGuardColor.srgbToCmyk({ r: r, g: g, b: b }, { gcr: gcr });
          var totalInk = cmyk.c + cmyk.m + cmyk.y + cmyk.k;
          if (limitTac && totalInk > 2.8) {
            var ratio = 2.8 / totalInk;
            cmyk.c *= ratio; cmyk.m *= ratio; cmyk.y *= ratio; cmyk.k = Math.min(1, cmyk.k * 1.05);
          }
          var outRgb = self.PrintGuardColor.cmykToSrgb(cmyk);
          pr = Math.max(0, Math.min(255, Math.round(outRgb.r)));
          pg = Math.max(0, Math.min(255, Math.round(outRgb.g)));
          pb = Math.max(0, Math.min(255, Math.round(outRgb.b)));
          if (pxIdx % stepSample === 0 && typeof self.PrintGuardColor.srgbToLab === 'function' && typeof self.PrintGuardColor.ciede2000 === 'function') {
            var labSrc = self.PrintGuardColor.srgbToLab({ r: r, g: g, b: b }, 'D50');
            var labPrf = self.PrintGuardColor.srgbToLab({ r: pr, g: pg, b: pb }, 'D50');
            var de = self.PrintGuardColor.ciede2000(labSrc, labPrf);
            deSum += de;
            if (de > maxDeltaE) maxDeltaE = de;
            if (de > 2.5) oogCount++;
            sampleCount++;
          }
        }
        data[i] = pr;
        data[i + 1] = pg;
        data[i + 2] = pb;
      }

      var avgDeltaE = sampleCount > 0 ? (deSum / sampleCount) : 0;
      var outOfGamutPct = sampleCount > 0 ? ((oogCount / sampleCount) * 100) : 0;

      self.postMessage({
        id: id,
        ok: true,
        type: 'soft_proof',
        buffer: data.buffer,
        width: width,
        height: height,
        avgDeltaE: avgDeltaE,
        maxDeltaE: maxDeltaE,
        outOfGamutPct: outOfGamutPct
      }, [data.buffer]);
      return;
    }

    if (msg.type === 'ink_zones') {
      var zw = msg.width | 0;
      var zh = msg.height | 0;
      var numZones = Math.max(4, Math.min(64, msg.numZones || 32));
      var px = new Uint8ClampedArray(msg.buffer);
      var sumsC = new Float64Array(numZones);
      var sumsM = new Float64Array(numZones);
      var sumsY = new Float64Array(numZones);
      var sumsK = new Float64Array(numZones);
      var counts = new Uint32Array(numZones);
      var peakTac = 0;
      var stepY = Math.max(1, Math.floor(zh / 160));
      var stepX = Math.max(1, Math.floor(zw / 256));

      for (var y = 0; y < zh; y += stepY) {
        for (var x = 0; x < zw; x += stepX) {
          var off = (y * zw + x) * 4;
          if (px[off + 3] < 200) continue;
          var zIdx = Math.min(numZones - 1, Math.floor((x / zw) * numZones));
          var cm = approxRgbToCmyk(px[off], px[off + 1], px[off + 2], 0.65);
          sumsC[zIdx] += cm.c;
          sumsM[zIdx] += cm.m;
          sumsY[zIdx] += cm.y;
          sumsK[zIdx] += cm.k;
          counts[zIdx]++;
          if (cm.tac > peakTac) peakTac = cm.tac;
        }
      }

      var zones = [];
      var totC = 0, totM = 0, totY = 0, totK = 0, nonEmpty = 0;
      for (var z = 0; z < numZones; z++) {
        var n = counts[z] || 1;
        var zc = Math.round((sumsC[z] / n) * 100);
        var zm = Math.round((sumsM[z] / n) * 100);
        var zy = Math.round((sumsY[z] / n) * 100);
        var zk = Math.round((sumsK[z] / n) * 100);
        zones.push({ zoneIndex: z + 1, c: zc, m: zm, y: zy, k: zk });
        if (counts[z] > 0) {
          totC += zc; totM += zm; totY += zy; totK += zk; nonEmpty++;
        }
      }
      var denom = nonEmpty || 1;
      self.postMessage({
        id: id,
        ok: true,
        type: 'ink_zones',
        avgC: Math.round(totC / denom),
        avgM: Math.round(totM / denom),
        avgY: Math.round(totY / denom),
        avgK: Math.round(totK / denom),
        peakTacPct: Math.round(peakTac * 100),
        zones: zones
      });
      return;
    }

    self.postMessage({ id: id, ok: false, error: 'Unknown worker message type' });
  } catch (err) {
    self.postMessage({ id: id, ok: false, error: String(err && err.message ? err.message : err) });
  }
};
