const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../tracking-data.js');

for (const market of ['네이버', '쿠팡', '에이블리']) {
  test(market + ': missing-order selection reports exact rows without modifying inputs or automatically excluding them', () => {
    const source = [['0001', market, '김 '], ['0002', market, '박'], ['other', '다른몰', '없는이름']];
    const names = ['박', '김', '없는이름', ' 김', '없는이름'];
    const before = structuredClone({ source, names });
    const selection = data.trackingSelection(source, market, names);
    assert.deepEqual(selection, {
      total: 5, included: [0, 1],
      missing: [{ index: 2, name: '없는이름' }, { index: 3, name: ' 김' }, { index: 4, name: '없는이름' }],
      groups: [{ name: '없는이름', count: 2 }, { name: '김', count: 1 }]
    });
    let orders, selected, build, validate;
    if (market === '네이버') {
      orders = names.map((name, i) => ['000' + i, name]);
      selected = selection.included.map(i => orders[i]);
      build = data.naverResult; validate = data.validateNaver;
    } else if (market === '쿠팡') {
      orders = names.map((name, i) => ['000' + i, '00G' + i, '00O' + i, '00P' + i, name]);
      selected = selection.included.map(i => orders[i]);
      build = data.coupangResult; validate = data.validateCoupang;
    } else {
      orders = data.ablyOrders([{ name: '발송 관리', rows: [['주문번호', '수취인명', '송장번호'], ...names.map((name, i) => ['000' + i, name, ''])] }]);
      selected = { ...orders, entries: selection.included.map(i => orders.entries[i]), excludedEntries: selection.missing.map(e => orders.entries[e.index]) };
      build = (source, model) => data.ablyResult(source, model).rows;
      validate = data.validateAbly;
    }
    assert.throws(() => build(source, orders), /부족/);
    const result = build(source, selected);
    assert.equal(result.length, 2);
    assert.equal(validate(source, selected, result).trackingPairs, 2);
    assert.deepEqual({ source, names }, before);
  });
}

test('exclusion does not excuse blank tracking values, blank order names, internal-space differences or reuse rows', () => {
  const source = [['', '네이버', '김'], ['0002', '네이버', '김']];
  assert.deepEqual(data.trackingSelection(source, '네이버', ['김', '없는이름']).included, [0]);
  assert.throws(() => data.naverResult(source, [['0001', '김']]), /비어/);
  assert.throws(() => data.trackingSelection(source, '네이버', ['  ']), /비어/);
  assert.equal(data.trackingSelection([['001', '네이버', '김 테스트']], '네이버', ['김테스트']).included.length, 0);
  const missing = data.trackingSelection([], '에이블리', ['김', '박']);
  assert.equal(missing.included.length, 0);
  assert.equal(missing.missing.length, 2);
});
