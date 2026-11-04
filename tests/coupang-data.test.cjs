const test = require('node:test');
const assert = require('node:assert/strict');
const { coupangHeaders, coupangWritable, coupangOrderHeaders, coupangOrders, coupangResult, validateCoupang } = require('../tracking-data.js');
const orders = [['0002','0022','000000000000000002','00222','박테스트'],['0001','0011','000000000000000001','00111','김테스트'],['0003','0033','000000000000000003','00333','김테스트']];
const tracking = [['003','쿠팡','김테스트'],['002','쿠팡','박테스트'],['001','쿠팡','김테스트'],['999','네이버','김테스트']];
test('extracts only designated source columns by header name without altering identifiers', () => {
 const input=[{name:'orders',rows:[['안내'],['수취인이름','주문번호','옵션ID','번호','묶음배송번호','수취인 주소'],['김테스트','000000000000000001','00111','0001','0011','복사하지 않음']]}];
 assert.deepEqual(coupangOrders(input),[orders[1]]);
 assert.throws(()=>coupangOrders([{name:'a',rows:[['주문번호','수취인이름']]}]),/번호·묶음/);
 assert.throws(()=>coupangOrders([...input,...input]),/여러 개/);
});
test('fills only eight red columns with stable recipient sorting and fixed values', () => {
 const before=structuredClone(orders);const rows=coupangResult(tracking,orders);
 assert.deepEqual(rows.map(row=>[row[0],row[4],row[26]]),[['0001','003','김테스트'],['0003','001','김테스트'],['0002','002','박테스트']]);
 rows.forEach(row=>{assert.equal(row.length,39);assert.equal(row[3],'롯데택배');assert.equal(row[5],'N');row.forEach((value,col)=>{if(!coupangWritable.includes(coupangHeaders[col]))assert.equal(value,'');});});
 assert.deepEqual(orders,before);
 assert.equal(validateCoupang(tracking,orders,rows).orderRows,3);
});
test('validates source field associations, tracking, duplication, fixed values and untouched columns', () => {
 const good=coupangResult(tracking,orders);
 const change=fn=>{const copy=structuredClone(good);fn(copy);return copy;};
 for(const column of [0,1,2,14,26]) assert.throws(()=>validateCoupang(tracking,orders,change(r=>r[0][column]='CORRUPT')),/주문 정보/);
 assert.throws(()=>validateCoupang(tracking,orders,change(r=>r[0][4]='WRONG')),/송장번호/);
 assert.throws(()=>validateCoupang(tracking,orders,change(r=>r[0][5]='Y')),/분리배송/);
 assert.throws(()=>validateCoupang(tracking,orders,change(r=>r[0][29]='원치않은 주소')),/빨간색/);
 assert.throws(()=>validateCoupang(tracking,orders,change(r=>r[1]=[...r[0]])),/주문 정보/);
 assert.throws(()=>validateCoupang(tracking,orders,[...good].reverse()),/정렬/);
 assert.throws(()=>coupangResult(tracking.slice(1),orders),/건수가/);
 assert.throws(()=>coupangResult([['1','쿠팡','다른이름']],[orders[0]]),/송장번호/);
 assert.equal(coupangResult([tracking[0],tracking[0]],[orders[1],orders[1]]).length,2);
});
