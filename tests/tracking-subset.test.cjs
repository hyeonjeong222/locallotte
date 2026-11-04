const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../tracking-data.js');

const adapters = [
  {
    market: '네이버', nameColumn: 4, trackingColumn: 3,
    orders: names => names.map((name, i) => ['000' + i, name]),
    build: data.naverResult, validate: data.validateNaver
  },
  {
    market: '쿠팡', nameColumn: 26, trackingColumn: 4,
    orders: names => names.map((name, i) => ['000' + i, '00G' + i, '00O' + i, '00P' + i, name]),
    build: data.coupangResult, validate: data.validateCoupang
  },
  {
    market: '에이블리', nameColumn: 1, trackingColumn: 2,
    orders: names => data.ablyOrders([{ name: '발송 관리', rows: [
      ['주문번호', '수취인명', '송장번호', '배송 메모'],
      ...names.map((name, i) => ['000' + i, name, '', '원문\n보존'])
    ] }]),
    build: (source, orders) => data.ablyResult(source, orders).rows,
    validate: data.validateAbly
  }
];

for (const adapter of adapters) {
  const { market, nameColumn, trackingColumn, orders, build, validate } = adapter;
  test(market + ': step 2 controls output despite surplus tracking before, between, and after matching names', () => {
    const source = [
      ['extra-before', market, '가'], ['0002', market, '박'],
      ['0003', market, '김'], ['extra-middle', market, '나'],
      ['0001', market, '김'], ['extra-same-name', market, '김'],
      ['extra-after', market, '최'], ['', market, 'unused-blank-tracking'],
      ['unused-blank-name', market, ''], ['other-market', '다른몰', '김']
    ];
    const input = orders(['박', '김', '김']);
    const before = structuredClone({ source, input });
    const result = build(source, input);
    assert.deepEqual(result.map(row => [row[nameColumn], row[trackingColumn]]), [
      ['김', '0003'], ['김', '0001'], ['박', '0002']
    ]);
    assert.equal(validate(source, input, result).trackingPairs, 3);
    assert.deepEqual({ source, input }, before);

    // Even a valid surplus tracking number for the same name must not replace
    // the chosen row: stable original order remains part of validation.
    const changed = structuredClone(result);
    changed[1][trackingColumn] = 'extra-same-name';
    assert.throws(() => validate(source, input, changed), /검증/);
    assert.throws(() => validate(source, input, result.slice(1)), /건수가/);
    assert.throws(() => validate(source, input, [...result, result[0]]), /건수가/);
  });

  test(market + ': unrelated surplus cannot fill missing names or reuse a matching row', () => {
    const source = [
      ['001', market, '김'], ['002', market, '박'],
      ['003', market, '이'], ['004', market, '최'],
      ['wrong-market', '다른몰', '김']
    ];
    assert.throws(() => build(source, orders(['김', '김'])), /건수가 부족/);
    assert.throws(() => build(source, orders(['없는이름'])), /수취인명/);
    assert.throws(() => build([['', market, '김'], ['002', market, '김']], orders(['김'])), /비어/);
    assert.throws(() => build([['001', market, '김 ']], orders(['김'])), /수취인명/);
    assert.equal(build([['001', market, '김'], ['001', market, '김'], ['extra', market, '김']], orders(['김', '김'])).length, 2);
  });
}
