const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tracking = require('../tracking-data.js');

function app(market, sheets) {
  const elements = new Map();
  const node = id => {
    if (!elements.has(id)) {
      const classList = { toggle() {} };
      elements.set(id, { classList, parentElement: { classList }, closest: () => ({ classList }) });
    }
    return elements.get(id);
  };
  const context = vm.createContext({ market, sheets: structuredClone(sheets), document: {
    querySelector: node, getElementById: id => node('#' + id), querySelectorAll: () => []
  } });
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'));
  run('var f={market,sheets,...findSource(sheets,market)};autoMap(f);files.set(market,f);convert()');
  return { run, node, output: () => JSON.parse(run('JSON.stringify(output.map(o=>o.values))')) };
}
const recipient = ['수취인명','수취인 연락처','배송지 주소','상품명','옵션 정보','수량','배송 메모'];
const row = ['테스트','01000000000','원본 주소','원본 상품','원본 옵션','2','문 앞\n부탁'];

for (const [market, name] of [[0, '네이버'], [1, '쿠팡']]) {
  test(name + ' accepts reordered shipping headers and ignores instruction tables and tracking values', () => {
    const headers = ['운송장번호', ...recipient.slice().reverse(), '상품주문번호', '주문번호'];
    const values = ['DO-NOT-COPY', ...row.slice().reverse(), '0001', '0002'];
    const sheets = [{ name: '작성 안내', rows: [headers, values] },
      { name: '발송 파일', rows: [...Array.from({ length: 35 }, () => []), headers, values, values] }];
    const a = app(market, sheets);
    assert.equal(a.run('f.sheet'), 1);
    assert.equal(a.run('f.header'), 35);
    assert.equal(a.node('#download').disabled, false);
    assert.deepEqual(a.output(), Array.from({ length: 2 }, () => [row[0], row[1], '', ...row.slice(2), name]));
  });

  test(name + ' does not substitute buyer fields or guess duplicate recipient columns', () => {
    for (const headers of [recipient.map(h => h === '수취인 연락처' ? '구매자전화번호' : h), [...recipient, '수취인 연락처']]) {
      const a = app(market, [{ name: '주문', rows: [headers, [...row, 'wrong']] }]);
      assert.equal(a.node('#download').disabled, true);
    }
    const a = app(market, [{ name: '주문', rows: [recipient, row] }]);
    assert.equal(a.run('orderColumnMap(["수취인전화번호","수취인 연락처"],0)[1]'), -2);
  });
}

test('Naver original columns take priority; optional phone 2 and blank values retain their meaning', () => {
  const headers = ['수취인명','수취인연락처1','수취인연락처2','통합배송지','상품명','옵션정보','수량','배송메세지','배송 메모','구매자연락처'];
  const a = app(0, [{ name: '주문', rows: [headers, ['테스트','01000000000','','주소','상품','','1','','다른 메모','잘못된 전화']] }]);
  assert.deepEqual(a.output()[0], ['테스트','01000000000','','주소','상품','','1','','네이버']);
  assert.equal(a.node('#download').disabled, false);
});

test('Coupang full shipment workbook retains its designated columns and ignores buyer information', () => {
  const row = Array(39).fill('');
  for (const [i, value] of [[0,'0001'],[2,'0002'],[4,'OLD'],[10,'원본상품'],[11,'옵션'],[22,'3'],[24,'구매자'],[25,'WRONG'],[26,'수취인'],[27,'01000000000'],[29,'주소'],[30,'경비실']]) row[i]=value;
  const a = app(1, [{ name: '발송', rows: [tracking.coupangHeaders, row] }]);
  assert.equal(a.node('#download').disabled, false);
  assert.deepEqual(a.output()[0], ['수취인','01000000000','','주소','원본상품','옵션','3','경비실','쿠팡']);
});

test('minimal step 2 inputs and output-only templates cannot create shipping information', () => {
  for (const [market, headers, values] of [
    [0, ['상품주문번호','수취인명'], ['0001','테스트']],
    [1, tracking.coupangOrderHeaders, ['0001','0002','0003','0004','테스트']],
    [0, tracking.naverHeaders, ['0001','택배,등기,소포','롯데택배','001','테스트']],
    [1, tracking.coupangHeaders, tracking.coupangResult([['001','쿠팡','테스트']], [['0001','0002','0003','0004','테스트']])[0]]
  ]) {
    const a = app(market, [{ name: '주문', rows: [headers, values] }]);
    assert.equal(a.node('#download').disabled, true);
    assert.ok(a.run('mappingProblems(f).length') > 0);
  }
});
