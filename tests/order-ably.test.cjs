const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Load the actual browser code with only its DOM sinks stubbed. Data selection,
// mapping, and conversion execute unchanged; no customer workbooks are stored.
function app() {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const classList = { toggle() {} };
      elements.set(id, { classList, parentElement: { classList }, closest: () => ({ classList }) });
    }
    return elements.get(id);
  };
  const context = vm.createContext({ document: {
    querySelector: element, getElementById: id => element('#' + id), querySelectorAll: () => []
  } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8'), context);
  return { context, element, run: code => vm.runInContext(code, context) };
}
const headers = ['수취인명', '수취인 연락처', '배송지 주소', '상품명', '옵션 정보', '수량', '배송 메모', '송장번호'];
const example = { name: '엑셀 일괄 발송 처리 유의사항', rows: [headers, ['안내예시', '000', '예시주소', '예시상품', '', '999', '예시메모', '예시송장']] };
const actual = { name: '발송 관리', rows: [headers,
  ['테스트나', '01000000001', '주소나', '상품나', '', '2', '문 앞\n부탁', '기존송장'],
  ['테스트가', '01000000002', '주소가', '상품가', '옵션가', '1', '', ''],
  ['테스트가', '01000000002', '주소가', '상품가', '옵션가', '1', '', '']
] };

test('Ably shipment management ignores the instruction example and preserves all order rows', () => {
  const { context, run, element } = app();
  context.input = structuredClone([example, actual]);
  const selected = JSON.parse(run('JSON.stringify(findSource(input,2))'));
  assert.deepEqual(selected, { sheet: 1, header: 0 });
  run('var f={market:2,sheets:input,...findSource(input,2)};autoMap(f);files.set(2,f);convert()');
  assert.deepEqual(JSON.parse(run('JSON.stringify(output.map(o=>o.values))')), [
    ['테스트나', '01000000001', '', '주소나', '상품나', '', '2', '문 앞\n부탁', '에이블리'],
    ['테스트가', '01000000002', '', '주소가', '상품가', '옵션가', '1', '', '에이블리'],
    ['테스트가', '01000000002', '', '주소가', '상품가', '옵션가', '1', '', '에이블리']
  ]);
  assert.equal(element('#download').disabled, false);
  assert.deepEqual(context.input, [example, actual]);
  run('f.sheet=0;autoMap(f);convert()');
  assert.equal(element('#download').disabled, true);
  assert.equal(run('output.length'), 0);
});

test('existing Ably order files still map correctly; missing columns and instruction-only files are blocked', () => {
  const { context, run, element } = app();
  context.input = [{ ...structuredClone(actual), name: '발주 관리' }];
  assert.deepEqual(JSON.parse(run('JSON.stringify(findSource(input,2))')), { sheet: 0, header: 0 });
  run('var f={market:2,sheets:input,...findSource(input,2)};autoMap(f);files.set(2,f);convert()');
  assert.equal(element('#download').disabled, false);
  context.input[0].rows[0][6] = '알 수 없는 열';
  run('autoMap(f);convert()');
  assert.equal(element('#download').disabled, true);
  assert.throws(() => { context.input=[example]; run('findSource(input,2)'); }, /주문 데이터 시트/);
});
