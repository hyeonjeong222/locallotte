const test = require('node:test');
const assert = require('node:assert/strict');
const { ablyOrders, ablyResult, validateAbly } = require('../tracking-data.js');
const sheets=[{name:'엑셀 일괄 발송 처리 유의사항',rows:[['발송 유의사항'],['수취인명','송장번호'],['샘플','123']]},{name:'발송 관리',rows:[['상품주문번호','택배사','택배사 코드','송장번호','수취인명','금액','메모'],['0002','원본택배','007','','박','1200','보존'],[],['0001','원본택배','007','old','김','0','첫째'],['0003','원본택배','007','','김','','둘째']]}];
const tracking=[['003','에이블리','김'],['002','에이블리','박'],['001','에이블리','김'],['999','쿠팡','김']];
test('detects data sheet and preserves entire rows with stable sort and blank row positions',()=>{
 const before=structuredClone(sheets);const model=ablyOrders(sheets);const result=ablyResult(tracking,model);
 assert.equal(model.sheetName,'발송 관리');assert.deepEqual(model.entries.map(e=>e.index),[1,3,4]);assert.deepEqual(result.rowOrder,[3,4,1]);
 assert.deepEqual(result.rows,[['0001','원본택배','007','003','김','0','첫째'],['0003','원본택배','007','001','김','','둘째'],['0002','원본택배','007','002','박','1200','보존']]);
 assert.deepEqual(sheets,before);assert.equal(validateAbly(tracking,model,result.rows).rows,3);
});
test('Ably rejects mismatched names, counts, corrupt original values and ambiguous headers',()=>{
 const model=ablyOrders(sheets);const result=ablyResult(tracking,model);
 const bad=structuredClone(result.rows);bad[0][1]='변경택배';assert.throws(()=>validateAbly(tracking,model,bad),/원본 정보/);
 const badTracking=structuredClone(result.rows);badTracking[0][3]='WRONG';assert.throws(()=>validateAbly(tracking,model,badTracking),/송장 순서/);
 assert.throws(()=>ablyResult(tracking.slice(1),model),/건수가/);
 assert.throws(()=>ablyResult(tracking.map(r=>r[1]==='에이블리'?[r[0],r[1],'다른이름']:r),model),/송장번호–수취인명/);
 assert.throws(()=>ablyOrders([sheets[1],sheets[1]]),/하나로/);
});
