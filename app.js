/* TagShelf app — DOM layer. All logic in core.js (TagCore). */
(function () {
  'use strict';
  var C = window.TagCore;
  var KEY = 'tagshelf-v1';
  var state;
  try { state = C.sanitizeState(JSON.parse(localStorage.getItem(KEY) || 'null')); }
  catch (e) { state = C.sanitizeState(null); }
  if (!state.items.length && !localStorage.getItem(KEY)) state.items = C.demoItems();
  var page = 0;
  var STYLE_LABELS = { shelf: '超市货架', burst: '清仓促销', stall: '摆摊手写', boutique: '精品黑金', fresh: '生鲜绿', mono: '极简黑白' };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { msg('保存失败：浏览器存储不可用'); } }
  function msg(t) { $('msg').textContent = t; }

  function applyTheme() {
    if (state.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', state.theme);
  }

  function barcodeHTML(code) {
    var bc = C.code39(code);
    if (!bc) return '';
    var bars = bc.elements.map(function (e) {
      return '<i style="flex:' + e.w + ';' + (e.bar ? '' : 'background:transparent') + '"></i>';
    }).join('');
    return '<div class="barcode" aria-hidden="true">' + bars + '</div><div class="code">' + esc(bc.text) + '</div>';
  }

  function tagHTML(it, fontPx) {
    var d = C.discount(it), u = C.unitPrice(it);
    var nameSize = it.name.length > 14 ? 0.92 : it.name.length > 9 ? 1.08 : 1.28;
    return '<div class="tag style-' + state.style + '" style="font-size:' + fontPx + 'px">' +
      (state.shop ? '<div class="shop">' + esc(state.shop) + '</div>' : '<div class="shop">&nbsp;</div>') +
      '<div><div class="name" style="font-size:' + nameSize + 'em">' + esc(it.name) + '</div>' +
      (it.spec ? '<div class="spec">' + esc(it.spec) + '</div>' : '') + '</div>' +
      '<div class="pricerow"><span class="now" style="font-size:2.15em">' + C.money(it.price) + '</span>' +
      (d ? '<span class="orig">' + C.money(it.orig) + '</span><span class="badge">' + d.zhe + '折 省' + C.money(d.save) + '</span>' : '') +
      (u ? '<span class="unit">' + esc(u.label) + '</span>' : '') + '</div>' +
      (it.code ? '<div>' + barcodeHTML(it.code) + '</div>' : '<div class="code">&nbsp;</div>') +
      '</div>';
  }

  function currentLayout() { return C.layout(state.tagW, state.tagH, state.margin, state.gap); }
  function visibleItems() {
    var q = $('search').value.trim().toLowerCase(), cat = $('filterCat').value;
    var list = state.items.filter(function (it) {
      return (!cat || it.cat === cat) && (!q || it.name.toLowerCase().indexOf(q) >= 0 || it.code.toLowerCase().indexOf(q) >= 0);
    });
    return C.sortItems(list, $('sortSel').value);
  }

  function renderSheet() {
    var lay = currentLayout();
    var expanded = C.expandCopies(state.items);
    var pages = C.paginate(expanded, lay.perPage);
    if (page >= pages.length) page = Math.max(0, pages.length - 1);
    $('layoutLine').textContent = lay.perPage
      ? 'A4 每页 ' + lay.cols + ' 列 × ' + lay.rows + ' 行 = ' + lay.perPage + ' 张' + (lay.rotated ? '（价签旋转90°更省纸）' : '') + '，纸面利用率约 ' + (100 - lay.wastePct) + '%，共 ' + expanded.length + ' 张 / ' + pages.length + ' 页'
      : '这个尺寸在 A4 上放不下，请调小价签或页边距。';
    $('pageLine').textContent = pages.length ? '第 ' + (page + 1) + ' / ' + pages.length + ' 页' : '暂无商品';
    var wrapW = Math.min($('sheet').parentElement.clientWidth - 8, 620);
    var scale = wrapW / 210;
    var sheet = $('sheet');
    sheet.style.width = wrapW + 'px';
    sheet.style.height = (297 * scale) + 'px';
    var fontPx = Math.max(7, lay.h * scale * 0.16);
    var html = '';
    (pages[page] || []).forEach(function (it, idx) {
      var col = idx % lay.cols, row = Math.floor(idx / lay.cols);
      var x = (lay.margin + col * (lay.w + lay.gap)) * scale;
      var y = (lay.margin + row * (lay.h + lay.gap)) * scale;
      html += '<div style="position:absolute;left:' + x + 'px;top:' + y + 'px;width:' + lay.w * scale + 'px;height:' + lay.h * scale + 'px">' +
        tagHTML(it, fontPx).replace('class="tag ', 'class="tag fill ') + '</div>';
    });
    if (!expanded.length) html = '<p style="padding:24px;color:#999">还没有商品，先粘贴导入或加一件。</p>';
    sheet.innerHTML = html;
    sheet.querySelectorAll('.tag.fill').forEach(function (el) { el.style.position = 'absolute'; el.style.inset = '0'; });
  }

  function render() {
    applyTheme();
    var st = C.stats(state.items);
    $('statLine').textContent = st.count ? '共 ' + st.count + ' 件 · 打印 ' + st.tags + ' 张 · ' + st.promoCount + ' 件在促销，平均降 ' + st.avgOffPct + '%，最多省 ' + C.money(st.maxSave) : '';
    var cats = Object.keys(st.cats);
    var curCat = $('filterCat').value;
    $('filterCat').innerHTML = '<option value="">全部分类</option>' + cats.map(function (c) { return '<option' + (c === curCat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var warns = C.health(state.items);
    $('health').innerHTML = warns.slice(0, 6).map(function (w) { return '<p>⚠️ 「' + esc(w.name) + '」' + esc(w.msg) + '</p>'; }).join('') +
      (warns.length > 6 ? '<p>…还有 ' + (warns.length - 6) + ' 条提醒</p>' : '');
    $('items').innerHTML = visibleItems().map(function (it) {
      var d = C.discount(it), u = C.unitPrice(it);
      return '<li><div><b>' + esc(it.name) + '</b> <span class="sub">' + esc(it.spec) + ' · ' + esc(it.cat) + (it.copies > 1 ? ' · ×' + it.copies + '份' : '') + '</span>' +
        '<div class="sub">' + (d ? d.zhe + '折 省' + C.money(d.save) + ' ' : '') + (u ? esc(u.label) : '') + (it.code ? ' · ' + esc(it.code) : '') + '</div></div>' +
        '<span class="price">' + C.money(it.price) + '</span>' +
        '<button class="btn ghost del" data-del="' + esc(it.id) + '" aria-label="删除' + esc(it.name) + '">✕</button></li>';
    }).join('') || '<li><span class="sub">没有符合条件的商品</span></li>';
    $('styleRow').innerHTML = C.STYLES.map(function (s) {
      return '<button class="btn' + (s === state.style ? ' on' : '') + '" data-style="' + s + '">' + STYLE_LABELS[s] + '</button>';
    }).join('');
    $('sizeSel').innerHTML = C.SIZES.map(function (s) { return '<option value="' + s.id + '"' + (s.id === state.sizeId ? ' selected' : '') + '>' + s.label + '</option>'; }).join('') + '<option value="custom"' + (state.sizeId === 'custom' ? ' selected' : '') + '>自定义</option>';
    $('tagW').value = state.tagW; $('tagH').value = state.tagH;
    $('margin').value = state.margin; $('gap').value = state.gap; $('shop').value = state.shop;
    renderSheet();
    save();
  }

  $('importBtn').addEventListener('click', function () {
    var r = C.parsePaste($('importText').value);
    if (!r.items.length) { $('importMsg').textContent = '没读到商品，检查一下格式：每行 品名,规格,原价,现价'; return; }
    state.items = $('replaceChk').checked ? r.items : state.items.concat(r.items).slice(0, 500);
    page = 0;
    $('importMsg').textContent = '已导入 ' + r.items.length + ' 件' + (r.skipped ? '，跳过 ' + r.skipped + ' 行' : '') + (r.truncated ? '，超过500件已截断' : '') + '。';
    render();
  });
  $('itemForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(e.target);
    state.items.push(C.normalizeItem({ name: f.get('name'), spec: f.get('spec'), orig: f.get('orig'), price: f.get('price'), code: f.get('code'), cat: f.get('cat') || '未分类', copies: f.get('copies') }));
    e.target.reset(); e.target.querySelector('[name=copies]').value = 1;
    render(); msg('已加入，价签预览已更新。');
  });
  $('items').addEventListener('click', function (e) {
    var id = e.target.getAttribute && e.target.getAttribute('data-del');
    if (!id) return;
    state.items = state.items.filter(function (i) { return i.id !== id; });
    render();
  });
  ['search', 'filterCat', 'sortSel'].forEach(function (id) { $(id).addEventListener('input', render); });
  $('styleRow').addEventListener('click', function (e) {
    var s = e.target.getAttribute && e.target.getAttribute('data-style');
    if (s) { state.style = s; render(); }
  });
  $('sizeSel').addEventListener('change', function () {
    var s = C.SIZES.filter(function (x) { return x.id === $('sizeSel').value; })[0];
    if (s) { state.sizeId = s.id; state.tagW = s.w; state.tagH = s.h; }
    else state.sizeId = 'custom';
    page = 0; render();
  });
  [['tagW', 'tagW'], ['tagH', 'tagH'], ['margin', 'margin'], ['gap', 'gap']].forEach(function (pair) {
    $(pair[0]).addEventListener('input', function () {
      state[pair[1]] = C.num($(pair[0]).value);
      if (pair[1] === 'tagW' || pair[1] === 'tagH') state.sizeId = 'custom';
      state = C.sanitizeState(state); page = 0; render();
    });
  });
  $('shop').addEventListener('input', function () { state.shop = $('shop').value.slice(0, 20); renderSheet(); save(); });
  $('prevPage').addEventListener('click', function () { page = Math.max(0, page - 1); renderSheet(); });
  $('nextPage').addEventListener('click', function () { page++; renderSheet(); });
  $('demoBtn').addEventListener('click', function () { state.items = C.demoItems(); page = 0; render(); msg('已载入虚构示例商品。'); });
  $('themeBtn').addEventListener('click', function () {
    state.theme = state.theme === 'dark' ? 'light' : state.theme === 'light' ? 'auto' : 'dark';
    render(); msg('主题：' + ({ auto: '跟随系统', light: '浅色', dark: '深色' })[state.theme]);
  });
  $('printBtn').addEventListener('click', function () {
    var lay = currentLayout();
    if (!lay.perPage || !state.items.length) { msg('没有可打印的价签。'); return; }
    var pages = C.paginate(C.expandCopies(state.items), lay.perPage);
    var fontPx = Math.max(9, lay.h * 0.62);
    $('printArea').innerHTML = pages.map(function (pg) {
      return '<div class="psheet">' + pg.map(function (it, idx) {
        var col = idx % lay.cols, row = Math.floor(idx / lay.cols);
        var x = lay.margin + col * (lay.w + lay.gap), y = lay.margin + row * (lay.h + lay.gap);
        return '<div style="position:absolute;left:' + x + 'mm;top:' + y + 'mm;width:' + lay.w + 'mm;height:' + lay.h + 'mm">' +
          tagHTML(it, fontPx).replace('class="tag ', 'class="tag fill ') + '</div>';
      }).join('') + '</div>';
    }).join('');
    $('printArea').querySelectorAll('.tag.fill').forEach(function (el) { el.style.position = 'absolute'; el.style.inset = '0'; });
    window.print();
  });
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  $('promoBtn').addEventListener('click', function () {
    var text = C.promoText(C.sortItems(state.items, 'discount'), state.shop);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { msg('特价清单已复制，可粘贴到微信群/朋友圈。'); }, function () { download('特价清单.txt', text); msg('复制失败，已下载为文本文件。'); });
    } else { download('特价清单.txt', text); msg('已下载特价清单文本。'); }
  });
  $('csvBtn').addEventListener('click', function () { download('价签台-商品表.csv', '﻿' + C.toCSV(state.items), 'text/csv;charset=utf-8'); msg('CSV 已导出。'); });
  $('jsonBtn').addEventListener('click', function () { download('价签台-备份.json', JSON.stringify(state, null, 2), 'application/json'); msg('备份已下载。'); });
  $('jsonFile').addEventListener('change', function () {
    var f = $('jsonFile').files[0]; if (!f) return;
    f.text().then(function (t) {
      try { state = C.sanitizeState(JSON.parse(t)); page = 0; render(); msg('备份已恢复，共 ' + state.items.length + ' 件。'); }
      catch (e) { msg('这个文件读不了，确认是价签台的 JSON 备份。'); }
    });
  });
  $('clearBtn').addEventListener('click', function () {
    if (!state.items.length) return;
    if (window.confirm('清空全部 ' + state.items.length + ' 件商品？建议先备份 JSON。')) { state.items = []; page = 0; render(); msg('已清空。'); }
  });
  window.addEventListener('resize', renderSheet);
  render();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
