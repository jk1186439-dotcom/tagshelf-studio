/* TagShelf core — pure logic, no DOM. UMD for browser + node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TagCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SIZES = [
    { id: 'shelf', label: '货架签 90×55mm', w: 90, h: 55 },
    { id: 'promo', label: '促销签 80×50mm', w: 80, h: 50 },
    { id: 'small', label: '小价签 70×40mm', w: 70, h: 40 },
    { id: 'mini', label: '迷你签 50×30mm', w: 50, h: 30 },
    { id: 'big', label: '大海报签 120×80mm', w: 120, h: 80 }
  ];
  var STYLES = ['shelf', 'burst', 'stall', 'boutique', 'fresh', 'mono'];
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/[¥￥,，\s元]/g, '')); return isFinite(n) ? n : 0; }
  function money(n) { n = Math.round((+n || 0) * 100) / 100; return '¥' + n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1'); }
  function uid() { return 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  function normalizeItem(raw) {
    raw = raw || {};
    return {
      id: String(raw.id || uid()),
      name: String(raw.name || '').trim().slice(0, 40),
      spec: String(raw.spec || '').trim().slice(0, 24),
      orig: Math.max(0, num(raw.orig)),
      price: Math.max(0, num(raw.price)),
      code: String(raw.code || '').trim().toUpperCase().slice(0, 24),
      cat: String(raw.cat || '未分类').trim().slice(0, 12) || '未分类',
      copies: clamp(Math.round(num(raw.copies)) || 1, 1, 99)
    };
  }

  /* Paste from Excel / price list. Columns: 品名,规格,原价,现价,条码,分类[,份数]
     Tab, comma, Chinese comma or semicolon separated. Header row skipped. */
  function parsePaste(text) {
    var items = [], skipped = 0;
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var s = line.trim(); if (!s) return;
      var parts = s.split(/\t|,|，|;|；/).map(function (p) { return p.trim(); });
      if (/品名|商品名|名称/.test(parts[0]) && /价/.test(s)) { skipped++; return; }
      if (parts.length < 2 || !parts[0]) { skipped++; return; }
      // Allow "品名 现价" two-column shorthand when 2nd part is a number
      var it;
      if (parts.length === 2 && isFinite(parseFloat(parts[1]))) {
        it = normalizeItem({ name: parts[0], price: parts[1] });
      } else {
        it = normalizeItem({ name: parts[0], spec: parts[1], orig: parts[2], price: parts[3], code: parts[4], cat: parts[5], copies: parts[6] });
      }
      if (!it.name) { skipped++; return; }
      items.push(it);
    });
    return { items: items.slice(0, 500), skipped: skipped, truncated: items.length > 500 };
  }

  function discount(it) {
    if (!it || !(it.orig > 0) || !(it.price >= 0) || it.price >= it.orig) return null;
    var off = (it.orig - it.price) / it.orig;
    return { offPct: Math.round(off * 100), zhe: Math.round(it.price / it.orig * 100) / 10, save: Math.round((it.orig - it.price) * 100) / 100 };
  }

  /* Unit price from spec text: 500g / 1.5kg / 250ml / 2L / 6个 / 500g×6 / 12片 */
  function unitPrice(it) {
    if (!it || !(it.price > 0)) return null;
    var spec = String(it.spec || '').toLowerCase().replace(/\s/g, '');
    var mult = 1, mm = spec.match(/[×x*](\d+(?:\.\d+)?)(个|只|包|片|枚|支|瓶|盒|袋)?/);
    if (mm) {
      mult = parseFloat(mm[1]) || 1;
      // 130抽×6包: price-per-pack is the useful figure, not per-sheet
      if (mm[2] && mult > 0) return { value: Math.round(it.price / mult * 100) / 100, label: money(it.price / mult) + '/' + mm[2] };
    }
    var m = spec.match(/(\d+(?:\.\d+)?)(kg|千克|g|克|ml|毫升|l|升|个|只|包|片|抽|枚|支|瓶|盒|袋)/);
    if (!m) return null;
    var qty = parseFloat(m[1]) * mult, unit = m[2];
    if (!(qty > 0)) return null;
    var base, per, label;
    if (unit === 'kg' || unit === '千克') { base = qty * 1000; per = 100; label = '100g'; }
    else if (unit === 'g' || unit === '克') { base = qty; per = 100; label = '100g'; }
    else if (unit === 'l' || unit === '升') { base = qty * 1000; per = 100; label = '100ml'; }
    else if (unit === 'ml' || unit === '毫升') { base = qty; per = 100; label = '100ml'; }
    else { base = qty; per = 1; label = unit; }
    var v = it.price / base * per;
    return { value: Math.round(v * 100) / 100, label: money(v) + '/' + label };
  }

  /* Code 39: 9 elements per char (bar,space,...), 3 wide. Pattern bit 1 = wide. */
  var C39 = {
    '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000', '4': '000110001',
    '5': '100110000', '6': '001110000', '7': '000100101', '8': '100100100', '9': '001100100',
    'A': '100001001', 'B': '001001001', 'C': '101001000', 'D': '000011001', 'E': '100011000',
    'F': '001011000', 'G': '000001101', 'H': '100001100', 'I': '001001100', 'J': '000011100',
    'K': '100000011', 'L': '001000011', 'M': '101000010', 'N': '000010011', 'O': '100010010',
    'P': '001010010', 'Q': '000000111', 'R': '100000110', 'S': '001000110', 'T': '000010110',
    'U': '110000001', 'V': '011000001', 'W': '111000000', 'X': '010010001', 'Y': '110010000',
    'Z': '011010000', '-': '010000101', '.': '110000100', ' ': '011000100', '*': '010010100',
    '$': '010101000', '/': '010100010', '+': '010001010', '%': '000101010'
  };
  var C39_ORDER = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
  function code39Checksum(text) {
    var sum = 0;
    for (var i = 0; i < text.length; i++) { var v = C39_ORDER.indexOf(text[i]); if (v < 0) return null; sum += v; }
    return C39_ORDER[sum % 43];
  }
  /* Returns {text, elements:[{bar:bool,w:1|3}]} including start/stop *, or null if unsupported chars. */
  function code39(text, withChecksum) {
    var t = String(text || '').toUpperCase();
    if (!t) return null;
    for (var i = 0; i < t.length; i++) if (!C39[t[i]] || t[i] === '*') return null;
    var full = t;
    if (withChecksum) { var c = code39Checksum(t); if (c == null) return null; full = t + c; }
    var seq = '*' + full + '*', elements = [];
    for (var j = 0; j < seq.length; j++) {
      var pat = C39[seq[j]];
      for (var k = 0; k < 9; k++) elements.push({ bar: k % 2 === 0, w: pat[k] === '1' ? 3 : 1 });
      if (j < seq.length - 1) elements.push({ bar: false, w: 1 }); // inter-character gap
    }
    return { text: full, elements: elements, totalWidth: elements.reduce(function (a, e) { return a + e.w; }, 0) };
  }

  /* A4 imposition: try both tag orientations, keep the denser one. */
  function layout(tagW, tagH, margin, gap, pageW, pageH) {
    pageW = pageW || 210; pageH = pageH || 297;
    margin = clamp(+margin || 0, 0, 30); gap = clamp(+gap || 0, 0, 20);
    function fit(w, h) {
      var cols = Math.floor((pageW - margin * 2 + gap) / (w + gap));
      var rows = Math.floor((pageH - margin * 2 + gap) / (h + gap));
      cols = Math.max(0, cols); rows = Math.max(0, rows);
      return { w: w, h: h, cols: cols, rows: rows, perPage: cols * rows };
    }
    var a = fit(tagW, tagH), b = fit(tagH, tagW);
    var best = (a.perPage === 0 && b.perPage > 0) || b.perPage >= a.perPage * 1.2 ? b : a; // rotate only for a clear gain
    best.rotated = best === b && tagW !== tagH;
    best.margin = margin; best.gap = gap; best.pageW = pageW; best.pageH = pageH;
    best.wastePct = best.perPage ? Math.round((1 - best.perPage * tagW * tagH / (pageW * pageH)) * 100) : 100;
    return best;
  }

  function expandCopies(items) {
    var out = [];
    (items || []).forEach(function (it) { for (var i = 0; i < (it.copies || 1); i++) out.push(it); });
    return out;
  }
  function paginate(list, perPage) {
    if (!(perPage > 0)) return list.length ? [list.slice()] : [];
    var pages = [];
    for (var i = 0; i < list.length; i += perPage) pages.push(list.slice(i, i + perPage));
    return pages;
  }

  function health(items) {
    var warnings = [], seenCode = {};
    (items || []).forEach(function (it) {
      function warn(msg) { warnings.push({ id: it.id, name: it.name, msg: msg }); }
      if (!(it.price > 0)) warn('缺现价，价签会空着');
      if (it.orig > 0 && it.price > it.orig) warn('现价比原价还高，疑似填反');
      if (it.orig > 0 && it.price === it.orig) warn('原价=现价，没有优惠可写');
      var d = discount(it);
      if (d && d.offPct > 90) warn('折扣超过九成，确认不是小数点标错');
      if (it.name.length > 18) warn('品名偏长，价签上会自动缩字号');
      if (it.code) {
        if (seenCode[it.code]) warn('条码与「' + seenCode[it.code] + '」重复');
        else seenCode[it.code] = it.name;
        if (!code39(it.code)) warn('条码含 Code39 不支持的字符，不会生成条纹');
      }
    });
    return warnings;
  }

  function stats(items) {
    items = items || [];
    var discs = items.map(discount).filter(Boolean);
    var cats = {};
    items.forEach(function (it) { cats[it.cat] = (cats[it.cat] || 0) + 1; });
    return {
      count: items.length,
      tags: expandCopies(items).length,
      promoCount: discs.length,
      avgOffPct: discs.length ? Math.round(discs.reduce(function (a, d) { return a + d.offPct; }, 0) / discs.length) : 0,
      maxSave: discs.length ? Math.max.apply(null, discs.map(function (d) { return d.save; })) : 0,
      cats: cats
    };
  }

  function sortItems(items, mode) {
    var list = (items || []).slice();
    if (mode === 'discount') list.sort(function (a, b) { var da = discount(a), db = discount(b); return (db ? db.offPct : -1) - (da ? da.offPct : -1); });
    else if (mode === 'priceAsc') list.sort(function (a, b) { return a.price - b.price; });
    else if (mode === 'priceDesc') list.sort(function (a, b) { return b.price - a.price; });
    else if (mode === 'name') list.sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
    return list;
  }

  function promoText(items, shop) {
    var lines = [(shop || '本店') + ' 今日特价'];
    (items || []).forEach(function (it) {
      var d = discount(it), u = unitPrice(it);
      var s = '· ' + it.name + (it.spec ? ' ' + it.spec : '') + ' ' + money(it.price);
      if (d) s += '（原价' + money(it.orig) + '，' + d.zhe + '折，省' + money(d.save) + '）';
      if (u) s += ' ' + u.label;
      lines.push(s);
    });
    return lines.join('\n');
  }

  function csvEscape(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(items) {
    var rows = [['品名', '规格', '原价', '现价', '折扣', '单位价', '条码', '分类', '份数']];
    (items || []).forEach(function (it) {
      var d = discount(it), u = unitPrice(it);
      rows.push([it.name, it.spec, it.orig || '', it.price || '', d ? d.zhe + '折' : '', u ? u.label : '', it.code, it.cat, it.copies]);
    });
    return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\n');
  }

  function sanitizeState(raw) {
    var s = { items: [], style: 'shelf', sizeId: 'shelf', tagW: 90, tagH: 55, margin: 8, gap: 3, shop: '', theme: 'auto' };
    if (!raw || typeof raw !== 'object') return s;
    if (Array.isArray(raw.items)) s.items = raw.items.slice(0, 500).map(normalizeItem).filter(function (i) { return i.name; });
    if (STYLES.indexOf(raw.style) >= 0) s.style = raw.style;
    if (SIZES.some(function (x) { return x.id === raw.sizeId; })) s.sizeId = raw.sizeId;
    s.tagW = clamp(num(raw.tagW) || 90, 30, 200); s.tagH = clamp(num(raw.tagH) || 55, 20, 200);
    s.margin = clamp(num(raw.margin), 0, 30); s.gap = clamp(num(raw.gap), 0, 20);
    s.shop = String(raw.shop || '').slice(0, 20);
    if (['auto', 'light', 'dark'].indexOf(raw.theme) >= 0) s.theme = raw.theme;
    return s;
  }

  function demoItems() {
    return [
      { name: '农家土鸡蛋', spec: '30个', orig: 39.9, price: 29.9, code: 'EGG30', cat: '生鲜', copies: 2 },
      { name: '五常大米', spec: '5kg', orig: 69, price: 54.9, code: 'RICE5K', cat: '粮油', copies: 1 },
      { name: '鲜牛奶', spec: '950ml', orig: 16.8, price: 12.9, code: 'MILK950', cat: '乳品', copies: 2 },
      { name: '洗衣液', spec: '2kg', orig: 49.9, price: 32.9, code: 'WASH2K', cat: '日化', copies: 1 },
      { name: '抽纸', spec: '130抽×6包', orig: 24.9, price: 17.9, code: 'TISSUE6', cat: '日化', copies: 1 },
      { name: '冷冻水饺', spec: '1kg', orig: 32.9, price: 23.9, code: 'DUMP1K', cat: '冷冻', copies: 1 }
    ].map(normalizeItem);
  }

  return {
    SIZES: SIZES, STYLES: STYLES, num: num, money: money, uid: uid, clamp: clamp,
    normalizeItem: normalizeItem, parsePaste: parsePaste, discount: discount,
    unitPrice: unitPrice, code39: code39, code39Checksum: code39Checksum,
    layout: layout, expandCopies: expandCopies, paginate: paginate,
    health: health, stats: stats, sortItems: sortItems, promoText: promoText,
    csvEscape: csvEscape, toCSV: toCSV, sanitizeState: sanitizeState, demoItems: demoItems
  };
});
