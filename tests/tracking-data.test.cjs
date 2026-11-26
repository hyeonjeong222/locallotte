const test = require('node:test');
const assert = require('node:assert/strict');
const { source, naverDefaults, naverPreview } = require('../tracking-data.js');

test('sorts by marketplace first, then Korean recipient name; keeps identifiers and duplicate rows', () => {
  const sheets = [{ name: '통합송장', rows: [
    ['안내 행'], ['수하인명', '기타', '운송장번호', '쇼핑몰'],
    ['가나다', 'ignored', '000000000002', '쿠팡'],
    ['박테스트', 'ignored', '00123456789012345678', '네이버'],
    ['김테스트', 'ignored', '000000000001', '네이버'],
    ['가나다', 'ignored', '000000000003', '에이블리'],
    ['김테스트', 'ignored', '000000000004', '네이버'],
    ['김테스트', 'ignored', '000000000004', '네이버'],
    [], ['', 'ignored only', '', '']
  ] }];
  const result = source(sheets);
  assert.equal(result.headerIndex, 1);
  assert.deepEqual(result.rows.map(row => row[0]), [
    '000000000001', '000000000004', '000000000004', '00123456789012345678', '000000000003', '000000000002'
  ]);
  assert.equal(result.rows.length, 6);
  assert.equal(sheets[0].rows[2][2], '000000000002');
});

test('retains missing values and unknown marketplaces for review', () => {
  const result = source([{ name: 'Sheet1', rows: [['운송장번호', '쇼핑몰', '수하인명'], ['', '기타', '가나다'], ['0', '네이버', '']] }]);
  assert.equal(result.rows.length, 2);
  assert.equal(result.missing, 2);
  assert.ok(result.rows.some(row => row[0] === '0'));
});

test('rejects missing headers and ambiguous matching sheets', () => {
  assert.throws(() => source([{ name: '잘못된양식', rows: [['이름', '송장']] }]), /세 열/);
  const sheet = { name: 'Sheet1', rows: [['운송장번호', '쇼핑몰', '수하인명']] };
  assert.throws(() => source([sheet, sheet]), /여러 개/);
  assert.throws(() => source([{ name: '중복', rows: [['운송장번호', '쇼핑몰', '수하인명', '쇼핑몰']] }]), /중복/);
});

test('fills exact Naver delivery defaults in every order row, preserving unrelated cells and the original', () => {
  const rows = [
    ['네이버 양식 안내'],
    ['상품주문번호', '택배사', '송장번호', '배송방법', '수취인명'],
    ['000123', '', '001234', '', '김테스트'],
    ['000124', '기존택배사', '005678', '기존배송방법', '박테스트'],
    [],
    ['000125', '', '', '', '최테스트'],
  ];
  const before = structuredClone(rows);
  const result = naverPreview(rows, 1);
  assert.deepEqual(naverDefaults, { '배송방법': '택배,등기,소포', '택배사': '롯데택배' });
  for (const index of [2, 3, 5]) {
    assert.equal(result[index][1], '롯데택배');
    assert.equal(result[index][3], '택배,등기,소포');
    for (const column of [0, 2, 4]) assert.equal(result[index][column], rows[index][column]);
  }
  assert.deepEqual(result[4], []);
  assert.deepEqual(result.slice(0, 2), rows.slice(0, 2));
  assert.deepEqual(rows, before);
});

test('does not guess Naver columns or populate blank template rows', () => {
  assert.throws(() => naverPreview([['배송방법', '택배사', '택배사']], 0), /하나로/);
  assert.throws(() => naverPreview([['상품주문번호', '택배사']], 0), /배송방법/);
  assert.deepEqual(naverPreview([['배송방법', '택배사'], []], 0), [['배송방법', '택배사'], []]);
});
const { naverOrders, naverResult, validateNaver } = require('../tracking-data.js');
test('Naver joins names, sorts rows, preserves identifiers and repeated orders', () => {
  const orders=naverOrders([{name:'주문',rows:[['안내'],['수취인명','상품주문번호'],['박테스트','000000000000000002'],['김테스트','000000000000000001'],['김테스트','000000000000000001']]}]);
  const input=[['0002','네이버','박테스트'],['999','쿠팡','김테스트'],['0001','네이버','김테스트'],['0001','네이버','김테스트']];
  const result=naverResult(input,orders);
  assert.deepEqual(result,[['000000000000000001','택배,등기,소포','롯데택배','0001','김테스트'],['000000000000000001','택배,등기,소포','롯데택배','0001','김테스트'],['000000000000000002','택배,등기,소포','롯데택배','0002','박테스트']]);
  assert.equal(orders[0][1],'박테스트');
});
test('Naver pastes sorted tracking rows in stable order for duplicate names', () => {
  const orders=[['0002','박'],['0001','김'],['0003','김']];
  const tracking=[['T3','네이버','김'],['T2','네이버','박'],['T1','네이버','김']];
  const result=naverResult(tracking,orders);
  assert.deepEqual(result.map(row=>[row[0],row[3],row[4]]),[['0001','T3','김'],['0003','T1','김'],['0002','T2','박']]);
  assert.deepEqual(validateNaver(tracking,orders,result),{orderPairs:3,trackingPairs:3,rows:3});
});

test('Naver validation rejects mismatched counts, names, blank identifiers and ambiguous headers', () => {
  assert.throws(()=>naverResult([['1','네이버','김']],[['a','김'],['b','김']]),/건수가/);
  assert.throws(()=>naverResult([['1','네이버','박']],[['a','김']]),/송장번호–수취인명/);
  assert.throws(()=>naverResult([['1','네이버','김 테스트']],[['a','김테스트']]),/송장번호–수취인명/);
  assert.throws(()=>naverResult([['','네이버','김']],[['a','김']]),/비어/);
  assert.throws(()=>naverOrders([{name:'a',rows:[['상품주문번호','수취인명'],['','김']]}]),/빈 주문/);
  assert.throws(()=>naverOrders([{name:'a',rows:[['상품주문번호','수취인명'],['상품주문번호','수취인명']]}]),/여러 개/);
});

test('independent validation catches corrupted output pairs, lost duplicates, ordering and defaults', () => {
  const orders=[['0001','김'],['0002','박']];
  const tracking=[['001','네이버','김'],['002','네이버','박']];
  const good=naverResult(tracking,orders);
  const change=(edit)=>{const rows=structuredClone(good);edit(rows);return rows;};
  assert.throws(()=>validateNaver(tracking,orders,change(r=>{[r[0][0],r[1][0]]=[r[1][0],r[0][0]]})),/상품주문번호–수취인명/);
  assert.throws(()=>validateNaver(tracking,orders,change(r=>{[r[0][3],r[1][3]]=[r[1][3],r[0][3]]})),/송장번호–수취인명/);
  assert.throws(()=>validateNaver(tracking,orders,change(r=>r[0][0]='1')),/상품주문번호–수취인명/);
  assert.throws(()=>validateNaver(tracking,orders,change(r=>r[1]=[...r[0]])),/상품주문번호–수취인명/);
  assert.throws(()=>validateNaver(tracking,orders,[...good].reverse()),/정렬/);
  assert.throws(()=>validateNaver(tracking,orders,change(r=>r[0][2]='다른택배')),/택배사/);
  assert.throws(()=>validateNaver(tracking,orders,good.slice(1)),/건수가/);
  const repeated=[['0001','김'],['0001','김']];
  const repeatedTracking=[['001','네이버','김'],['001','네이버','김']];
  assert.equal(validateNaver(repeatedTracking,repeated,naverResult(repeatedTracking,repeated)).rows,2);
});
