/* TagShelf core tests — node test.js */
const C = require('./core.js');
let n = 0, fail = 0;
function ok(cond, label) { n++; if (!cond) { fail++; console.error('FAIL', label); } }
function eq(a, b, label) { ok(a === b, label + ' got=' + a + ' want=' + b); }

// money / num
eq(C.money(29.9), '¥29.9', 'money trim'); eq(C.money(30), '¥30', 'money int'); eq(C.money(0.1 + 0.2), '¥0.3', 'money float');
eq(C.num('¥1,299.5'), 1299.5, 'num currency');

// parsePaste
let r = C.parsePaste('品名,规格,原价,现价,条码,分类,份数\n鸡蛋,30个,39.9,29.9,EGG30,生鲜,2\n牛奶\t950ml\t16.8\t12.9\tMILK\t乳品\t1\n\n坏行');
eq(r.items.length, 2, 'paste count'); eq(r.items[0].copies, 2, 'paste copies'); eq(r.items[1].price, 12.9, 'paste tab');
ok(r.skipped >= 2, 'paste skipped header+bad');
r = C.parsePaste('苹果 8.8'); eq(r.items.length, 0, 'space-only line not parsed as 2col');
r = C.parsePaste('苹果,8.8'); eq(r.items[0].price, 8.8, 'two-col shorthand');
r = C.parsePaste(Array.from({ length: 600 }, (_, i) => '品' + i + ',1个,2,1').join('\n'));
eq(r.items.length, 500, 'paste cap 500'); ok(r.truncated, 'paste truncated flag');

// discount
let d = C.discount({ orig: 39.9, price: 29.9 });
eq(d.offPct, 25, 'discount pct'); eq(d.zhe, 7.5, 'discount zhe'); eq(d.save, 10, 'discount save');
eq(C.discount({ orig: 10, price: 10 }), null, 'no discount equal');
eq(C.discount({ orig: 10, price: 12 }), null, 'no discount higher');
eq(C.discount({ orig: 0, price: 5 }), null, 'no orig');

// unit price
eq(C.unitPrice({ price: 54.9, spec: '5kg' }).label, '¥1.1/100g', 'unit kg');
eq(C.unitPrice({ price: 12.9, spec: '950ml' }).label, '¥1.36/100ml', 'unit ml');
eq(C.unitPrice({ price: 29.9, spec: '30个' }).label, '¥1/个', 'unit count');
eq(C.unitPrice({ price: 17.9, spec: '130抽×6包' }).label, '¥2.98/包', 'unit per-pack');
eq(C.unitPrice({ price: 10, spec: '大包装' }), null, 'unit unparseable');
eq(C.unitPrice({ price: 0, spec: '500g' }), null, 'unit zero price');

// code39
let bc = C.code39('EGG30');
ok(bc && bc.text === 'EGG30', 'code39 text');
eq(bc.elements.length, 7 * 9 + 6, 'code39 elements with gaps'); // * + 5 + *
ok(bc.elements[0].bar && bc.elements[0].w === 1, 'code39 start narrow bar');
eq(C.code39('中文'), null, 'code39 rejects CJK');
eq(C.code39('A*B'), null, 'code39 rejects star');
eq(C.code39(''), null, 'code39 empty');
eq(C.code39('abc').text, 'ABC', 'code39 uppercases');
// every charset char: exactly 3 wide elements
'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'.split('').forEach(ch => {
  const one = C.code39(ch);
  const wide = one.elements.filter(e => e.w === 3).length;
  eq(wide, 9, 'code39 wide count char=' + ch); // start* (3) + char (3) + stop* (3)
});
// checksum: CODE39 -> values sum mod43; verify against order string manually
eq(C.code39Checksum('A'), 'A', 'checksum A=10');
eq(C.code39('A', true).text.length, 2, 'checksum appended');

// layout
let lay = C.layout(90, 55, 8, 3);
eq(lay.cols, 2, 'layout cols'); eq(lay.rows, 4, 'layout rows'); eq(lay.perPage, 8, 'layout perPage');
ok(lay.wastePct >= 0 && lay.wastePct < 100, 'layout waste');
lay = C.layout(50, 30, 5, 2); ok(lay.perPage >= 24, 'mini many per page got ' + lay.perPage);
lay = C.layout(190, 190, 8, 3); eq(lay.perPage, 1, 'huge tag one per page');
lay = C.layout(300, 300, 8, 3); eq(lay.perPage, 0, 'oversize zero');
lay = C.layout(55, 90, 8, 3); ok(lay.perPage >= 8, 'portrait tag fits');

// copies / paginate
eq(C.expandCopies([{ copies: 3 }, { copies: 1 }]).length, 4, 'expand copies');
eq(C.paginate([1, 2, 3, 4, 5], 2).length, 3, 'paginate pages');
eq(C.paginate([], 8).length, 0, 'paginate empty');

// health
let items = [
  C.normalizeItem({ name: '甲', price: 0 }),
  C.normalizeItem({ name: '乙', orig: 10, price: 12 }),
  C.normalizeItem({ name: '丙', orig: 100, price: 5 }),
  C.normalizeItem({ name: '丁', price: 5, code: 'DUP1' }),
  C.normalizeItem({ name: '戊', price: 6, code: 'DUP1' }),
  C.normalizeItem({ name: '己', price: 6, code: '中文码' })
];
let w = C.health(items);
ok(w.length >= 5, 'health warnings count ' + w.length);
ok(w.some(x => x.msg.includes('重复')), 'health dup code');
ok(w.some(x => x.msg.includes('填反')), 'health reversed price');

// stats / sort / promo / csv
let demo = C.demoItems();
let st = C.stats(demo);
eq(st.count, 6, 'stats count'); eq(st.tags, 8, 'stats tags with copies'); eq(st.promoCount, 6, 'stats promo');
ok(st.maxSave > 0, 'stats maxSave');
let sorted = C.sortItems(demo, 'discount');
ok(C.discount(sorted[0]).offPct >= C.discount(sorted[sorted.length - 1]).offPct, 'sort discount desc');
let promo = C.promoText(demo, '惠民小店');
ok(promo.includes('惠民小店 今日特价') && promo.includes('折'), 'promo text');
let csv = C.toCSV([C.normalizeItem({ name: '=HYPERLINK("x")', price: 1 })]);
ok(csv.includes("'=HYPERLINK"), 'csv formula injection guard');
ok(C.toCSV(demo).split('\n').length === 7, 'csv rows');

// sanitize
let s = C.sanitizeState({ items: [{ name: 'x', price: '3' }, { name: '' }], style: 'nope', tagW: 9999, theme: 'dark' });
eq(s.items.length, 1, 'sanitize items'); eq(s.style, 'shelf', 'sanitize style fallback');
eq(s.tagW, 200, 'sanitize clamp'); eq(s.theme, 'dark', 'sanitize theme');
eq(C.sanitizeState(null).items.length, 0, 'sanitize null');
eq(C.sanitizeState('junk').style, 'shelf', 'sanitize junk');

// fuzz: random items never crash core, layout invariants hold
let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 300; i++) {
  const its = Array.from({ length: Math.floor(rnd() * 30) }, (_, j) => C.normalizeItem({
    name: '品' + j + 'x'.repeat(Math.floor(rnd() * 25)), spec: Math.floor(rnd() * 2000) + ['g', 'kg', 'ml', '个'][Math.floor(rnd() * 4)],
    orig: rnd() * 200, price: rnd() * 200, code: 'C' + Math.floor(rnd() * 5), copies: 1 + Math.floor(rnd() * 5)
  }));
  C.health(its); C.stats(its); C.toCSV(its); C.promoText(its, '店');
  its.forEach(it => { C.discount(it); C.unitPrice(it); if (it.code) C.code39(it.code); });
  const l = C.layout(30 + rnd() * 170, 20 + rnd() * 180, rnd() * 30, rnd() * 20);
  ok(l.perPage === l.cols * l.rows, 'fuzz layout invariant');
  const pages = C.paginate(C.expandCopies(its), l.perPage || 1);
  eq(pages.flat().length, C.expandCopies(its).length, 'fuzz paginate conservation');
}

console.log((fail ? 'FAILED ' : 'ALL PASS ') + (n - fail) + '/' + n);
process.exit(fail ? 1 : 0);
