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
    assert.throws(() => build([['001', market, '김 테스트']], orders(['김테스트'])), /수취인명/);
    assert.equal(build([['001', market, '김'], ['001', market, '김'], ['extra', market, '김']], orders(['김', '김'])).length, 2);
  });

  test(market + ': matches only boundary whitespace while preserving original names, duplicate order and source data', () => {
    const source = [
      ['wrong-market', '다른몰', '김테스트'],
      ['000000000003', market, '\t김테스트'],
      ['000000000002', market, '박테스트\u00a0'],
      ['000000000001', market, '김테스트 '],
      ['surplus', market, '김테스트']
    ];
    const input = orders(['\u00a0박테스트\r\n', '김테스트 ', ' 김테스트']);
    const before = structuredClone({ source, input });
    const result = build(source, input);
    assert.deepEqual(result.map(row => [row[nameColumn], row[trackingColumn]]), [
      ['김테스트 ', '000000000003'], [' 김테스트', '000000000001'], ['\u00a0박테스트\r\n', '000000000002']
    ]);
    assert.equal(validate(source, input, result).trackingPairs, 3);
    assert.deepEqual({ source, input }, before);

    // Matching tolerates boundary whitespace, but output must still retain
    // the exact order-file name and the selected source tracking number.
    const renamed = structuredClone(result);
    renamed[0][nameColumn] = renamed[0][nameColumn].trim();
    assert.throws(() => validate(source, input, renamed), /검증/);
    const changed = structuredClone(result);
    changed[0][trackingColumn] = 'surplus';
    assert.throws(() => validate(source, input, changed), /검증/);
    const swapped = structuredClone(result);
    [swapped[0][trackingColumn], swapped[1][trackingColumn]] = [swapped[1][trackingColumn], swapped[0][trackingColumn]];
    assert.throws(() => validate(source, input, swapped), /검증/);
  });

  test(market + ': whitespace handling cannot invent matches, reuse tracking rows or skip blank tracking numbers', () => {
    assert.throws(() => build([['001', market, ' 김테스트 ']], orders(['김테스트', '김테스트 '])), /건수가 부족/);
    assert.throws(() => build([['001', '다른몰', ' 김테스트 ']], orders(['김테스트'])), /건수가 부족/);
    assert.throws(() => build([['', market, ' 김테스트 '], ['002', market, '김테스트']], orders(['김테스트'])), /비어/);
    for (const differentName of ['김 테스트', '김테스투', '김테스트\u200b']) {
      assert.throws(() => build([['001', market, differentName]], orders(['김테스트'])), /수취인명/);
    }
    assert.throws(() => build([['001', market, ' \t']], orders(['김테스트'])), /수취인명/);
    assert.throws(() => build([['001', market, ' \t']], orders([' \t'])), /비어|빈/);
  });
}
