const HEAD=['받는사람','전화번호','전화번호2','주소','상품명','옵션','내품수량','배송메세지','쇼핑몰'];
const ALIAS=[['수취인명','수취인','수령인','수령인명','받는사람','받는분','수취인이름'],['수취인연락처1','수취인연락처','수취인전화번호','수취인휴대폰','수령인연락처','수취인휴대전화','전화번호','연락처','휴대폰'],['수취인연락처2','수취인전화번호2','전화번호2'],['통합배송지','수취인주소','수령인주소','배송지','배송지주소','주소','기본주소','수취인주소1','배송지기본주소'],['상품명','등록상품명','노출상품명','주문상품명'],['옵션정보','옵션','옵션명','등록옵션명','상품옵션'],['수량','주문수량','구매수량','내품수량'],['배송메세지','배송메시지','배송요청사항','배송요청메시지','배송요청사항내용'],['상세주소','배송지상세주소','수취인주소2'],['상품주문번호','주문상품번호','주문번호','묶음배송번호']];
const FIXED={0:['수취인명','수취인연락처1','수취인연락처2','통합배송지','상품명','옵션정보','수량','배송메세지'],1:['수취인이름','수취인전화번호','','수취인 주소','등록상품명','등록옵션명','구매수(수량)','배송메세지'],2:['수취인명','수취인 연락처','','배송지 주소','상품명','옵션 정보','수량','배송 메모']};
// Known recipient/order header variants for Naver and Coupang shipping files.
// Buyer contact fields are intentionally not substitutes for recipient fields.
const SHIPPING_ALIASES=[['수취인명','수취인이름'],['수취인연락처1','수취인전화번호','수취인 연락처'],['수취인연락처2','수취인전화번호2'],['통합배송지','수취인 주소','배송지 주소'],['상품명','등록상품명'],['옵션정보','등록옵션명'],['수량','구매수(수량)'],['배송메세지','배송메시지','배송 메모']];
function orderColumnMap(headers,market){
 const normalized=headers.map(norm);
 return FIXED[market].map((primary,key)=>{
  if(!primary)return -1;
  const exact=normalized.flatMap((name,index)=>name===norm(primary)?[index]:[]);
  if(exact.length)return exact.length===1?exact[0]:-2;
  if(market!==0&&market!==1)return -1;
  const aliases=new Set(SHIPPING_ALIASES[key].map(norm));
  const matches=normalized.flatMap((name,index)=>aliases.has(name)?[index]:[]);
  return matches.length===1?matches[0]:matches.length>1?-2:-1;
 });
}
function mappingProblems(file){
 const problems=[];
 if(!isOrderSheet(file.sheets[file.sheet],file.market))return ['안내 시트는 주문으로 변환할 수 없습니다.'];
 FIXED[file.market].forEach((name,key)=>{
  if(!name)return;
  if(file.map[key]===-2)problems.push(HEAD[key]+' (열 이름 중복 또는 연결 모호)');
  else if(file.map[key]<0&&key!==2)problems.push(HEAD[key]+' ('+name+')');
 });
 if(!problems.length){
  const rows=file.sheets[file.sheet].rows.slice(file.header+1).filter(row=>row.some(value=>String(value??'').trim()));
  if(rows.length&&!rows.some(row=>[1,3,4,6].some(key=>String(row[file.map[key]]??'').trim())))problems.push('배송 정보 값이 없습니다. 배송 정보가 포함된 전체 주문 파일을 등록해 주세요.');
 }
 return problems;
}
const MARKETS=[['네이버','N','#03b864','NAVER SMARTSTORE'],['쿠팡','C','#ed6654','COUPANG'],['에이블리','A','#202a3b','ABLY']];let files=new Map(),output=[],issues=[];const $=s=>document.querySelector(s),norm=v=>String(v??'').replace(/[\s()_\-·]/g,'').toLowerCase(),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$('#headers').innerHTML=HEAD.map(h=>`<th>${h}</th>`).join('');$('#uploads').innerHTML=MARKETS.map(([n,l,c,en],i)=>`<article class="card"><div class="cardtop"><div class="logo" style="background:${c}">${l}</div><div><div class="cardtitle">${n}</div><div class="sub">${en}</div></div><span id="order-state${i}" class="state-pill">등록 대기</span></div>${i===0?'<div class="naver-password-notice" role="note">비밀번호는 반드시 <strong>0000</strong>으로 지정해 주세요.</div>':""}<label class="drop" id="drop${i}" tabindex="0" role="button" aria-label="${n} 주문 파일 등록"><strong>＋</strong>파일 선택 또는 끌어놓기<small>${i===0?'주문·발송 파일 지원 · 암호 자동 해제':i===2?'발주 관리 · 발송 관리 파일 지원':'주문·발송 파일 지원 · .xlsx · .csv'}</small><input type="file" hidden accept=".xlsx,.csv" data-i="${i}"></label><div class="filename" id="file${i}">아직 등록된 파일이 없어요</div></article>`).join('');
document.querySelectorAll('#uploads input[type=file]').forEach(el=>el.onchange=()=>load(+el.dataset.i,el.files[0]));MARKETS.forEach((_,i)=>{const el=$('#drop'+i);el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.querySelector('input').click()}};el.ondragover=e=>{e.preventDefault();el.classList.add('drag')};el.ondragleave=()=>el.classList.remove('drag');el.ondrop=e=>{e.preventDefault();el.classList.remove('drag');load(i,e.dataTransfer.files[0])}});
function xml(s){const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('엑셀 내부 형식을 읽을 수 없습니다.');return d}function nodes(d,n){return [...d.getElementsByTagNameNS('*',n)]}function text(d,n){return nodes(d,n).map(x=>x.textContent).join('')}function col(s){let a=0;for(const c of s.replace(/\d/g,''))a=a*26+c.charCodeAt(0)-64;return a-1}
function csv(s){s=s.replace(/^\uFEFF/,'');let rows=[],row=[],v='',q=false;for(let i=0;i<s.length;i++){let c=s[i];if(c==='"'){if(q&&s[i+1]==='"'){v+='"';i++}else q=!q}else if(c===','&&!q){row.push(v);v=''}else if((c==='\r'||c==='\n')&&!q){row.push(v);rows.push(row);row=[];v='';if(c==='\r'&&s[i+1]==='\n')i++}else v+=c}if(q)throw Error('CSV 따옴표 형식이 올바르지 않습니다.');if(v||row.length){row.push(v);rows.push(row)}return rows}
async function readFile(f,market){if(f.size>30*1024*1024)throw Error('30MB 이하 파일을 등록해 주세요.');const b=await f.arrayBuffer();if(/\.csv$/i.test(f.name)){let s=new TextDecoder('utf-8').decode(b);if(s.includes('\uFFFD'))s=new TextDecoder('euc-kr').decode(b);return [{name:'CSV',rows:csv(s)}]}if(!/\.xlsx$/i.test(f.name))throw Error('.xlsx 또는 .csv 파일을 사용해 주세요. 네이버 암호 파일은 자동으로 해제합니다.');const unlocked=await unlockNaver(b,market);let z;try{z=await JSZip.loadAsync(unlocked)}catch{throw Error('파일을 열 수 없습니다. 올바른 .xlsx 파일인지 확인해 주세요.')}const shared=z.file('xl/sharedStrings.xml')?nodes(xml(await z.file('xl/sharedStrings.xml').async('string')),'si').map(x=>text(x,'t')):[];const wb=xml(await z.file('xl/workbook.xml').async('string'));const rel=xml(await z.file('xl/_rels/workbook.xml.rels').async('string'));const sheets=[];for(const sh of nodes(wb,'sheet')){const id=sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');const target=nodes(rel,'Relationship').find(x=>x.getAttribute('Id')===id)?.getAttribute('Target');if(!target)continue;const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');const entry=z.file(path);if(!entry)continue;const d=xml(await entry.async('string'));let rows=[];for(const r of nodes(d,'row')){let row=[];for(const c of nodes(r,'c')){const t=c.getAttribute('t'),v=text(c,'v');row[col(c.getAttribute('r'))]=t==='s'?(shared[+v]??''):t==='inlineStr'?text(c,'t'):v}rows.push(row)}if(rows.some(r=>r.some(Boolean)))sheets.push({name:sh.getAttribute('name'),rows})}if(!sheets.length)throw Error('주문 데이터가 있는 시트가 없습니다.');return sheets}
function autoMap(f){f.map=orderColumnMap(f.sheets[f.sheet].rows[f.header]||[],f.market)}
function isOrderSheet(sheet,market){return !['안내','유의사항','작성방법','작성안내','사용방법','엑셀 일괄 발송 처리 유의사항'].some(name=>norm(name)===norm(sheet.name))}
function findSource(sheets,market){let best=null,score=-1;sheets.forEach((s,i)=>{if(!isOrderSheet(s,market))return;s.rows.slice(0,100).forEach((row,j)=>{const mapped=orderColumnMap(row,market);const matched=mapped.reduce((sum,column,key)=>sum+(column>=0?(key===2?1:10):0),0);if(matched>score){score=matched;best={sheet:i,header:j}}})});if(!best)throw Error('안내 시트를 제외한 주문 데이터 시트가 없습니다.');return best}
async function load(i,f){if(!f)return;$('#message').classList.remove('is-error');$('#message').textContent='파일을 읽고 있습니다…';const status=document.getElementById('order-state'+i);if(status){status.textContent='확인 중';status.className='state-pill busy';}try{const sheets=await readFile(f,i),selected=findSource(sheets,i),o={market:i,name:f.name,sheets,...selected};autoMap(o);files.set(i,o);render();const problems=mappingProblems(o);$('#message').classList.toggle('is-error',problems.length>0);$('#message').textContent=problems.length?'1번 택배 접수에 필요한 배송 정보가 없거나 열을 구분할 수 없습니다. 아래 열 연결을 확인하고, 주문번호와 이름만 있는 파일이라면 배송 정보가 포함된 전체 주문 파일을 등록해 주세요.':'지정한 열만 원본 순서대로 복사합니다. 중복·빈 값·수량을 임의로 변경하지 않습니다.'}catch(e){$('#message').classList.add('is-error');$('#message').textContent=e.message+(files.has(i)?' 이전에 등록한 파일은 그대로 유지됩니다.':'');convert();if(status){status.textContent='등록 실패';status.className='state-pill error';}}}
function render(){MARKETS.forEach((_,i)=>{$('#file'+i).innerHTML=files.has(i)?`${esc(files.get(i).name)} <button class="remove" data-remove="${i}" aria-label="파일 제거">×</button>`:'아직 등록된 파일이 없어요'});document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{files.delete(+b.dataset.remove);render()});$('#mapping').innerHTML=[...files].map(([i,f])=>{const rows=f.sheets[f.sheet].rows,headers=rows[f.header]||[];return `<details ${mappingProblems(f).length>0?'open':''}><summary>${MARKETS[i][0]} · 열 연결 확인<span class="mapping-status">${mappingProblems(f).length>0?'필수 열 확인이 필요해요':'자동 연결됨 · 필요할 때 펼쳐보세요'}</span></summary><p class="maphint">지정 열만 고정 연결합니다. 중복 제거·합배송·자동 보정 없이 원본 값을 복사합니다. 배송메시지까지 원문 그대로 가져옵니다.</p><div class="mapgrid"><label class="field">시트<select data-file="${i}" data-kind="sheet">${f.sheets.map((s,j)=>`<option value="${j}" ${j===f.sheet?'selected':''} ${isOrderSheet(s,i)?'':'disabled'}>${esc(s.name)}</option>`).join('')}</select></label><label class="field">제목 행<select data-file="${i}" data-kind="header">${rows.slice(0,100).map((r,j)=>`<option value="${j}" ${j===f.header?'selected':''}>${j+1}행 · ${esc(r.filter(Boolean).slice(0,3).join(' / '))}</option>`).join('')}</select></label>${HEAD.slice(0,8).map((h,k)=>`<label class="field">${h}<select data-file="${i}" data-kind="map" data-key="${k}" disabled><option value="-1">빈칸 (지정 열 없음)</option>${headers.map((h,j)=>`<option value="${j}" ${f.map[k]===j?'selected':''}>${esc(h||'빈 열')} (${j+1}열)</option>`).join('')}</select></label>`).join('')}</div></details>`}).join('');document.querySelectorAll('[data-kind]').forEach(s=>s.onchange=()=>{const f=files.get(+s.dataset.file);if(s.dataset.kind==='map')f.map[+s.dataset.key]=+s.value;else{f[s.dataset.kind]=+s.value;if(s.dataset.kind==='sheet')f.header=findSource([f.sheets[f.sheet]],f.market).header;autoMap(f)}render()});convert()}
function convert(){output=[];issues=[];let missing=[];for(const [i,f]of files){mappingProblems(f).forEach(problem=>missing.push(MARKETS[i][0]+': '+problem));const sheet=f.sheets[f.sheet];if(!isOrderSheet(sheet,i)){missing.push(MARKETS[i][0]+': 안내 시트는 주문으로 변환할 수 없습니다.');continue}const rows=sheet.rows;for(let r=f.header+1;r<rows.length;r++){const raw=rows[r];if(!raw.some(x=>String(x??'')!==''))continue;const get=k=>f.map[k]<0?'':String(raw[f.map[k]]??'');const values=[get(0),get(1),get(2),get(3),get(4),get(5),get(6),get(7),MARKETS[i][0]];output.push({values,errors:[],source:MARKETS[i][0]+' '+(r+1)+'행'})}}$('#count').textContent=output.length+'건';$('#preview').innerHTML=output.length?output.slice(0,200).map(o=>'<tr>'+o.values.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="9" class="empty">주문 파일을 등록하면 결과를 확인할 수 있어요.<small>쇼핑몰별 주문을 위 등록 칸에 올려주세요.</small></td></tr>';$('#summary').textContent=missing.length?'1번 택배 접수에 필요한 열을 확인해 주세요: '+missing.join(' / '):output.length?output.length+'건 · 원본 순서·중복·빈 값 그대로 복사'+(output.length>200?' · 미리보기 200건':''):'파일 등록 → 지정 열 확인 → 결과 다운로드';$('#download').disabled=!output.length||missing.length>0;updateOrderUI(missing);}
function updateOrderUI(missing){
 const count=document.getElementById('orders-file-count'),rows=document.getElementById('orders-row-count'),next=document.getElementById('orders-next');
 if(count)count.textContent=files.size+' / 3';if(rows)rows.textContent=output.length+'건';
 if(next){next.textContent=missing.length?'열 연결을 확인해 주세요':output.length?'미리보기 확인 후 다운로드하세요':'주문 파일을 등록해 주세요';next.parentElement.classList.toggle('needs-attention',missing.length>0);}
 MARKETS.forEach((_,i)=>{const label=document.getElementById('order-state'+i),file=files.get(i),invalid=file&&mappingProblems(file).length>0;if(label){label.textContent=invalid?'확인 필요':file?'등록 완료':'등록 대기';label.className='state-pill'+(invalid?' error':file?' ready':'');label.closest('.card').classList.toggle('has-file',!!file);}});
}
function letters(i){let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
async function buildWorkbook(buffer,data,columnCount=9){const z=await JSZip.loadAsync(buffer),d=xml(await z.file('xl/worksheets/sheet1.xml').async('string')),ns=d.documentElement.namespaceURI,sd=nodes(d,'sheetData')[0],old=nodes(sd,'row'),styles={};for(const r of old.slice(1))for(const c of nodes(r,'c')){const k=col(c.getAttribute('r'));if(styles[k]===undefined&&c.hasAttribute('s'))styles[k]=c.getAttribute('s')}old.slice(1).forEach(r=>r.remove());data.forEach((v,j)=>{let row=d.createElementNS(ns,'row');row.setAttribute('r',j+2);v.forEach((value,k)=>{let c=d.createElementNS(ns,'c');c.setAttribute('r',letters(k)+(j+2));if(styles[k]!==undefined)c.setAttribute('s',styles[k]);c.setAttribute('t','inlineStr');let is=d.createElementNS(ns,'is'),t=d.createElementNS(ns,'t');t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');t.textContent=String(value);is.append(t);c.append(is);row.append(c)});sd.append(row)});nodes(d,'dimension')[0]?.setAttribute('ref',`A1:${letters(columnCount-1)}${data.length+1}`);nodes(d,'autoFilter')[0]?.setAttribute('ref',`A1:${letters(columnCount-1)}${data.length+1}`);z.file('xl/worksheets/sheet1.xml',new XMLSerializer().serializeToString(d));if(z.file('xl/workbook.xml')){const wd=xml(await z.file('xl/workbook.xml').async('string'));nodes(wd,'definedName').filter(n=>n.getAttribute('name')==='_xlnm._FilterDatabase').forEach(n=>n.textContent=`Sheet1!$A$1:$${letters(columnCount-1)}$${data.length+1}`);z.file('xl/workbook.xml',new XMLSerializer().serializeToString(wd))}return z.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
$('#download').onclick=async()=>{const b=$('#download');b.disabled=true;$('#message').classList.remove('is-error');try{const templateBytes=Uint8Array.from(atob(LOTTE_TEMPLATE_BASE64),c=>c.charCodeAt(0));const blob=await buildWorkbook(templateBytes,output.map(o=>o.values));const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='롯데_택배접수_'+new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);$('#message').textContent='다운로드했습니다. 롯데 접수 화면에서 최종 확인 후 등록해 주세요.'}catch(e){$('#message').classList.add('is-error');$('#message').textContent=e.message}finally{convert()}};$('#reset').onclick=()=>{files.clear();document.querySelectorAll('#uploads input[type=file]').forEach(x=>x.value='');$('#message').textContent='';render()};
// Preserve the uploaded Ably workbook; only move complete order rows and fill tracking cells.
async function buildAblyWorkbook(buffer, model, result) {
  const zip = await JSZip.loadAsync(buffer);
  const workbook = xml(await zip.file('xl/workbook.xml').async('string'));
  const relations = xml(await zip.file('xl/_rels/workbook.xml.rels').async('string'));
  const sheet = nodes(workbook, 'sheet').find(item => item.getAttribute('name') === model.sheetName);
  const relationId = sheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = nodes(relations, 'Relationship').find(item => item.getAttribute('Id') === relationId)?.getAttribute('Target');
  if (!target) throw Error('에이블리 발송 관리 시트를 찾지 못했습니다.');
  const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  const document = xml(await zip.file(path).async('string'));
  const data = nodes(document, 'sheetData')[0];
  const originalRows = [...data.children].filter(node => node.localName === 'row');
  // These features need reference relocation when sorting; never silently corrupt them.
  if (nodes(document, 'f').length || nodes(document, 'mergeCell').length || nodes(document, 'hyperlink').length || nodes(document, 'drawing').length || nodes(document, 'legacyDrawing').length || nodes(document, 'tablePart').length) {
    throw Error('에이블리 발송 관리 시트에 수식·병합·링크 등 정렬 시 별도 처리가 필요한 내용이 있습니다. 파일을 확인해 주세요.');
  }
  const excludedEntries = model.excludedEntries || [];
  if (excludedEntries.length && ['conditionalFormatting', 'dataValidations', 'rowBreaks', 'extLst'].some(tag => nodes(document, tag).length)) {
    throw Error('에이블리 파일에 행 제외 시 별도 처리가 필요한 조건부 서식·유효성 검사 등이 있습니다. 파일을 확인해 주세요.');
  }
  if (excludedEntries.length) {
    if (nodes(workbook, 'definedName').length) throw Error('에이블리 파일에 이름 정의가 있어 행을 자동으로 제외할 수 없습니다. 파일을 확인해 주세요.');
    for (const entry of Object.values(zip.files).filter(entry => /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name) && entry.name !== path)) {
      if (nodes(xml(await entry.async('string')), 'f').length) throw Error('에이블리 다른 시트에 수식이 있어 행을 자동으로 제외할 수 없습니다. 파일을 확인해 주세요.');
    }
  }
  const replacements = model.entries.map((entry, index) => {
    const destination = originalRows[entry.index];
    const original = originalRows[result.rowOrder[index]];
    if (!destination || !original) throw Error('에이블리 원본 행을 확인하지 못했습니다.');
    const row = original.cloneNode(true);
    const rowNumber = destination.getAttribute('r');
    row.setAttribute('r', rowNumber);
    [...row.children].filter(cell => cell.localName === 'c').forEach(cell => cell.setAttribute('r', cell.getAttribute('r').replace(/\d+$/, rowNumber)));
    const reference = letters(model.trackingColumn) + rowNumber;
    let cell = [...row.children].find(cell => cell.localName === 'c' && col(cell.getAttribute('r')) === model.trackingColumn);
    if (!cell) {
      cell = document.createElementNS(document.documentElement.namespaceURI, 'c');
      cell.setAttribute('r', reference);
      const next = [...row.children].find(cell => cell.localName === 'c' && col(cell.getAttribute('r')) > model.trackingColumn);
      row.insertBefore(cell, next || null);
    }
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    cell.setAttribute('t', 'inlineStr');
    const inline = document.createElementNS(document.documentElement.namespaceURI, 'is');
    const value = document.createElementNS(document.documentElement.namespaceURI, 't');
    value.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    value.textContent = result.rows[index][model.trackingColumn];
    inline.append(value); cell.append(inline);
    return { destination, row };
  });
  replacements.forEach(({ destination, row }) => data.replaceChild(row, destination));
  if (excludedEntries.length) {
    const removedNumbers = excludedEntries.map(entry => {
      const row = originalRows[entry.index];
      if (!row || model.entries.some(kept => kept.index === entry.index)) throw Error('제외할 에이블리 주문 행 검증에 실패했습니다.');
      const rowNumber = Number(row.getAttribute('r'));
      row.remove();
      return rowNumber;
    });
    const shifted = number => Math.max(1, number - removedNumbers.filter(removed => removed <= number).length);
    for (const row of nodes(data, 'row')) {
      const rowNumber = shifted(Number(row.getAttribute('r')));
      row.setAttribute('r', rowNumber);
      nodes(row, 'c').forEach(cell => cell.setAttribute('r', cell.getAttribute('r').replace(/\d+$/, rowNumber)));
    }
    for (const node of [...nodes(document, 'dimension'), ...nodes(document, 'autoFilter')]) {
      node.setAttribute('ref', node.getAttribute('ref').replace(/(\$?[A-Z]+\$?)(\d+)/g, (_, column, row) => column + shifted(Number(row))));
    }
  }
  zip.file(path, new XMLSerializer().serializeToString(document));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
