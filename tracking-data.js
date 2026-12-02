/* Source rows remain strings so tracking identifiers are never coerced to numbers. */
(() => {
  const required = ['운송장번호', '쇼핑몰', '수하인명'];
  const normalize = value => String(value ?? '').replace(/\s/g, '');
  // Match boundary whitespace only; keep the original names in every output.
  const recipientKey = value => String(value ?? '').trim();
  const collator = new Intl.Collator('ko', { usage: 'sort', numeric: false });
  const naverDefaults = Object.freeze({ '배송방법': '택배,등기,소포', '택배사': '롯데택배' });

  function naverPreview(rows, headerIndex) {
    const headers = (rows[headerIndex] || []).map(normalize);
    const columns = Object.keys(naverDefaults).map(name => {
      const matches = headers.flatMap((header, index) => header === name ? [index] : []);
      if (matches.length !== 1) throw Error('네이버 양식의 ' + name + ' 열을 하나로 확인할 수 없습니다. 제목 행을 확인해 주세요.');
      return matches[0];
    });
    const defaults = Object.values(naverDefaults);
    const preview = rows.map((row, index) => {
      const copy = [...row];
      if (index > headerIndex && row.some((value, column) => !columns.includes(column) && String(value ?? '').trim() !== '')) {
        columns.forEach((column, key) => { copy[column] = defaults[key]; });
      }
      return copy;
    });
    return preview;
  }

  function source(sheets) {
    const matches = [];
    sheets.forEach((sheet, sheetIndex) => {
      sheet.rows.slice(0, 100).forEach((row, headerIndex) => {
        const headers = row.map(normalize);
        if (required.every(name => headers.includes(name))) {
          if (required.some(name => headers.filter(h => h === name).length !== 1)) {
            throw Error('운송장번호·쇼핑몰·수하인명 열이 중복되어 있습니다. 열 제목을 확인해 주세요.');
          }
          matches.push({ sheetIndex, headerIndex, columns: required.map(name => headers.indexOf(name)) });
        }
      });
    });
    if (!matches.length) throw Error('운송장번호, 쇼핑몰, 수하인명 세 열을 찾지 못했습니다. 파일은 등록되었으니 양식을 확인해 주세요.');
    if (matches.length > 1) throw Error('세 열이 있는 시트 또는 제목 행이 여러 개입니다. 통합 송장 데이터 하나만 포함된 파일로 등록해 주세요.');
    const match = matches[0];
    const rows = sheets[match.sheetIndex].rows.slice(match.headerIndex + 1)
      .map((row, index) => ({ values: match.columns.map(column => String(row[column] ?? '')), index }))
      .filter(row => row.values.some(value => value.trim() !== ''));
    rows.sort((a, b) => collator.compare(a.values[1].trim(), b.values[1].trim())
      || collator.compare(a.values[2].trim(), b.values[2].trim()) || a.index - b.index);
    return { ...match, sheetName: sheets[match.sheetIndex].name, rows: rows.map(row => row.values),
      missing: rows.filter(row => row.values.some(value => !value.trim())).length };
  }

  const coupangHeaders = Object.freeze(["번호", "묶음배송번호", "주문번호", "택배사", "운송장번호", "분리배송 Y/N", "분리배송 출고예정일", "주문시 출고예정일", "출고일(발송일)", "주문일", "등록상품명", "등록옵션명", "노출상품명(옵션명)", "노출상품ID", "옵션ID", "최초등록옵션명", "업체상품코드", "바코드", "결제액", "배송비구분", "배송비", "도서산간 추가배송비", "구매수(수량)", "옵션판매가(판매단가)", "구매자", "구매자전화번호", "수취인이름", "수취인전화번호", "우편번호", "수취인 주소", "배송메세지", "상품별 추가메시지", "주문자 추가메시지", "배송완료일", "구매확정일자", "개인통관번호(PCCC)", "통관용구매자전화번호", "기타", "결제위치"]);
  const coupangWritable = Object.freeze(['번호', '묶음배송번호', '주문번호', '택배사', '운송장번호', '분리배송 Y/N', '옵션ID', '수취인이름']);
  const coupangDefaults = Object.freeze({ '택배사': '롯데택배', '분리배송 Y/N': 'N' });
  const coupangOrderHeaders = Object.freeze(['번호', '묶음배송번호', '주문번호', '옵션ID', '수취인이름']);
  const coupangOrderColumns = coupangOrderHeaders.map(name => coupangHeaders.indexOf(name));

  function coupangOrders(sheets) {
    const matches = [];
    sheets.forEach(sheet => sheet.rows.slice(0, 100).forEach((row, headerIndex) => {
      const headers = row.map(normalize);
      if (!coupangOrderHeaders.every(name => headers.includes(normalize(name)))) return;
      if (coupangOrderHeaders.some(name => headers.filter(h => h === normalize(name)).length !== 1)) {
        throw Error('쿠팡 주문 정보에 같은 제목의 열이 여러 개 있습니다.');
      }
      matches.push({ sheet, headerIndex, columns: coupangOrderHeaders.map(name => headers.indexOf(normalize(name))) });
    }));
    if (matches.length !== 1) throw Error(matches.length ? '쿠팡 주문 정보가 있는 시트 또는 제목 행이 여러 개입니다.' : '번호·묶음배송번호·주문번호·옵션ID·수취인이름 열이 있는 쿠팡 주문 파일을 등록해 주세요.');
    const { sheet, headerIndex, columns } = matches[0];
    const rows = sheet.rows.slice(headerIndex + 1)
      .filter(row => row.some(value => String(value ?? '').trim()))
      .map(row => columns.map(column => String(row[column] ?? '')));
    if (!rows.length) throw Error('쿠팡 주문 정보 파일에 주문 행이 없습니다.');
    if (rows.some(row => !row[4].trim())) throw Error('쿠팡 주문 정보에 수취인이름이 빈 행이 있습니다.');
    return rows;
  }

  function validateCoupang(sourceRows, orders, result) {
    const sortedOrders = sortByName(orders, 4);
    const tracking = trackingForOrders(sourceRows, '쿠팡', sortedOrders.map(row => row[4]));
    if (!orders.length || !tracking.length) throw Error('쿠팡 주문 정보와 송장 데이터가 모두 필요합니다.');
    if (orders.some(row => !row[4]?.trim())) throw Error('쿠팡 주문 정보에 수취인이름이 빈 행이 있습니다.');
    if (tracking.some(row => !row[0]?.trim() || !row[2]?.trim())) throw Error('쿠팡 송장번호 또는 수하인명이 비어 있습니다.');
    if (orders.length !== tracking.length || result.length !== orders.length) {
      throw Error('쿠팡 건수가 다릅니다. 주문 ' + orders.length + '건 / 송장 ' + tracking.length + '건 / 결과 ' + result.length + '건');
    }
    verifyPairs(orders, result.map(row => coupangOrderColumns.map(column => row[column] ?? '')), '쿠팡 주문 정보–수취인이름');
    verifyTrackingPairs(tracking.map(row => [row[0], row[2]]), result.map(row => [row[4], row[26]]), '쿠팡 송장번호–수취인이름');
    const sortedTracking = sortByName(tracking, 2);
    result.forEach((row, index) => {
      if (coupangOrderColumns.some((column, key) => (row[column] ?? '') !== sortedOrders[index][key]) || row[4] !== sortedTracking[index][0]) {
        throw Error('쿠팡 수취인이름 정렬 또는 동일 이름의 원본 순서 검증 실패: 결과 ' + (index + 2) + '행');
      }
      if (row[3] !== coupangDefaults['택배사'] || row[5] !== coupangDefaults['분리배송 Y/N']) {
        throw Error('쿠팡 택배사·분리배송 검증 실패: 결과 ' + (index + 2) + '행');
      }
      row.forEach((value, column) => {
        if (!coupangWritable.includes(coupangHeaders[column]) && String(value ?? '') !== '') {
          throw Error('빨간색 항목 외의 열에 값이 있습니다: 결과 ' + (index + 2) + '행');
        }
      });
    });
    return { orderRows: orders.length, trackingPairs: tracking.length, rows: result.length };
  }

  function coupangResult(sourceRows, orders) {
    const sorted = sortByName(orders, 4);
    const tracking = trackingForOrders(sourceRows, '쿠팡', sorted.map(row => row[4]));
    const result = sorted.map((order, index) => {
      const row = Array(coupangHeaders.length).fill('');
      coupangOrderColumns.forEach((column, key) => { row[column] = order[key]; });
      row[3] = coupangDefaults['택배사'];
      row[4] = tracking[index]?.[0] ?? '';
      row[5] = coupangDefaults['분리배송 Y/N'];
      return row;
    });
    validateCoupang(sourceRows, orders, result);
    return result;
  }

  const naverHeaders = ['상품주문번호', '배송방법', '택배사', '송장번호', '수취인명'];

  function naverOrders(sheets) {
    const matches = [];
    sheets.forEach(sheet => sheet.rows.slice(0, 100).forEach((row, headerIndex) => {
      const headers = row.map(normalize);
      if (!['상품주문번호', '수취인명'].every(name => headers.includes(name))) return;
      if (['상품주문번호', '수취인명'].some(name => headers.filter(h => h === name).length !== 1)) {
        throw Error('상품주문번호 또는 수취인명 열이 중복되어 있습니다.');
      }
      matches.push({ sheet, headerIndex, columns: ['상품주문번호', '수취인명'].map(name => headers.indexOf(name)) });
    }));
    if (matches.length !== 1) throw Error(matches.length ? '상품주문번호·수취인명이 있는 시트 또는 제목 행이 여러 개입니다.' : '상품주문번호와 수취인명 열을 찾을 수 없습니다.');
    const { sheet, headerIndex, columns } = matches[0];
    const rows = sheet.rows.slice(headerIndex + 1)
      .filter(row => row.some(value => String(value ?? '').trim()))
      .map(row => columns.map(column => String(row[column] ?? '')));
    if (!rows.length) throw Error('상품주문번호와 수취인명이 들어 있는 주문 행이 없습니다.');
    if (rows.some(row => row.some(value => !value.trim()))) throw Error('상품주문번호 또는 수취인명이 빈 주문 행이 있습니다.');
    return rows;
  }

  function sortByName(rows, column) {
    return rows.map((row, index) => ({ row, index }))
      .sort((a, b) => collator.compare(a.row[column].trim(), b.row[column].trim()) || a.index - b.index)
      .map(item => item.row);
  }

  // Report unavailable matches without changing orders or bypassing validation.
  // Callers must explicitly opt in before filtering out the reported indexes.
  function trackingSelection(sourceRows, market, names) {
    const available = new Map();
    sourceRows.forEach(row => {
      if (row[1].trim() !== market) return;
      const key = recipientKey(row[2]);
      available.set(key, (available.get(key) || 0) + 1);
    });
    const included = [], missing = [];
    const groups = new Map();
    names.forEach((name, index) => {
      const key = recipientKey(name);
      if (!key) throw Error('수취인명이 비어 있습니다. 주문 파일을 확인해 주세요.');
      const remaining = available.get(key) || 0;
      if (remaining) {
        available.set(key, remaining - 1);
        included.push(index);
      } else {
        missing.push({ index, name });
        groups.set(key, (groups.get(key) || 0) + 1);
      }
    });
    return { included, missing, groups: [...groups].map(([name, count]) => ({ name, count })), total: names.length };
  }

  // Step 2 defines the output rows. Consume matching tracking rows once each,
  // retaining the original order for equal names; surplus rows are unused.
  // Ignore boundary whitespace in keys, never internal spaces or other spelling.
  function trackingForOrders(sourceRows, market, names) {
    const groups = new Map();
    sourceRows.forEach(row => {
      if (row[1].trim() !== market) return;
      const key = recipientKey(row[2]);
      if (!groups.has(key)) groups.set(key, { rows: [], used: 0 });
      groups.get(key).rows.push(row);
    });
    return names.map(name => {
      const group = groups.get(recipientKey(name));
      if (!group || group.used >= group.rows.length) {
        throw Error(market + ' 송장번호–수취인명 검증 실패: 2번 주문에 필요한 송장 건수가 부족합니다. 수취인명: ' + name);
      }
      const row = group.rows[group.used++];
      if (!row[0]?.trim() || !row[2]?.trim()) throw Error(market + ' 송장번호 또는 수하인명이 비어 있습니다.');
      return row;
    });
  }

  function verifyPairs(expected, actual, label) {
    const counts = new Map();
    for (const pair of expected) {
      const key = JSON.stringify(pair);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    actual.forEach((pair, index) => {
      const key = JSON.stringify(pair);
      if (!counts.get(key)) throw Error(label + ' 검증 실패: 결과 ' + (index + 2) + '행이 원본과 일치하지 않습니다.');
      counts.set(key, counts.get(key) - 1);
    });
    if ([...counts.values()].some(count => count !== 0)) throw Error(label + ' 검증 실패: 원본의 일부 행이 누락되었습니다.');
  }

  function verifyTrackingPairs(expected, actual, label) {
    const keys = pairs => pairs.map(([tracking, name]) => [tracking, recipientKey(name)]);
    verifyPairs(keys(expected), keys(actual), label);
  }

  function validateNaver(sourceRows, orders, result) {
    const sortedOrders = sortByName(orders, 1);
    const tracking = trackingForOrders(sourceRows, '네이버', sortedOrders.map(row => row[1]));
    if (!orders.length || !tracking.length) throw Error('네이버 주문 정보와 송장 데이터가 모두 필요합니다.');
    if (orders.some(row => !row[0]?.trim() || !row[1]?.trim())) throw Error('상품주문번호 또는 수취인명이 비어 있습니다.');
    if (tracking.some(row => !row[0]?.trim() || !row[2]?.trim())) throw Error('네이버 송장번호 또는 수하인명이 비어 있습니다.');
    if (orders.length !== tracking.length || result.length !== orders.length) {
      throw Error('네이버 건수가 다릅니다. 주문 ' + orders.length + '건 / 송장 ' + tracking.length + '건 / 결과 ' + result.length + '건');
    }
    verifyPairs(orders.map(row => [row[0], row[1]]), result.map(row => [row[0], row[4]]), '상품주문번호–수취인명');
    verifyTrackingPairs(tracking.map(row => [row[0], row[2]]), result.map(row => [row[3], row[4]]), '송장번호–수취인명');
    const sortedTracking = sortByName(tracking, 2);
    result.forEach((row, index) => {
      if (row[0] !== sortedOrders[index][0] || row[4] !== sortedOrders[index][1] || row[3] !== sortedTracking[index][0]) {
        throw Error('수취인명 정렬 또는 동일 이름의 원본 순서 검증 실패: 결과 ' + (index + 2) + '행');
      }
      if (row[1] !== naverDefaults['배송방법'] || row[2] !== naverDefaults['택배사']) {
        throw Error('배송방법·택배사 검증 실패: 결과 ' + (index + 2) + '행');
      }
    });
    return { orderPairs: orders.length, trackingPairs: tracking.length, rows: result.length };
  }

  function naverResult(sourceRows, orders) {
    const sorted = sortByName(orders, 1);
    const tracking = trackingForOrders(sourceRows, '네이버', sorted.map(row => row[1]));
    const result = sorted.map(([id, name], index) =>
      [id, naverDefaults['배송방법'], naverDefaults['택배사'], tracking[index]?.[0] ?? '', name]);
    validateNaver(sourceRows, orders, result);
    return result;
  }

  function ablyOrders(sheets) {
    const matches = [];
    // Ably's instruction sheet includes an example table with the same headers.
    sheets.filter(sheet => sheet.name !== '엑셀 일괄 발송 처리 유의사항').forEach(sheet => sheet.rows.slice(0, 100).forEach((row, headerIndex) => {
      const headers = row.map(normalize);
      if (!['수취인명', '송장번호'].every(name => headers.includes(name))) return;
      if (['수취인명', '송장번호'].some(name => headers.filter(h => h === name).length !== 1)) throw Error('에이블리 수취인명 또는 송장번호 열이 중복되어 있습니다.');
      matches.push({ sheetName: sheet.name, headerIndex, headers: row, nameColumn: headers.indexOf('수취인명'), trackingColumn: headers.indexOf('송장번호'), sheetRows: sheet.rows });
    }));
    if (matches.length !== 1) throw Error(matches.length ? '에이블리 발송 관리 시트를 하나로 확인할 수 없습니다.' : '수취인명과 송장번호 열이 있는 에이블리 파일을 등록해 주세요.');
    const model = matches[0];
    model.entries = model.sheetRows.map((values, index) => ({ values, index }))
      .filter(entry => entry.index > model.headerIndex && entry.values.some(value => String(value ?? '').trim()));
    if (!model.entries.length) throw Error('에이블리 발송 관리 파일에 주문 행이 없습니다.');
    if (model.entries.some(entry => !String(entry.values[model.nameColumn] ?? '').trim())) throw Error('에이블리 수취인명이 빈 주문 행이 있습니다.');
    return model;
  }

  function validateAbly(sourceRows, model, result) {
    const sorted = model.entries.slice().sort((a, b) => collator.compare(a.values[model.nameColumn].trim(), b.values[model.nameColumn].trim()) || a.index - b.index);
    const tracking = trackingForOrders(sourceRows, '에이블리', sorted.map(entry => entry.values[model.nameColumn]));
    if (!tracking.length) throw Error('통합 송장 파일에 에이블리 송장이 없습니다.');
    if (tracking.some(row => !row[0]?.trim() || !row[2]?.trim())) throw Error('에이블리 송장번호 또는 수하인명이 비어 있습니다.');
    if (tracking.length !== model.entries.length || result.length !== model.entries.length) throw Error('에이블리 건수가 다릅니다. 주문 ' + model.entries.length + '건 / 송장 ' + tracking.length + '건 / 결과 ' + result.length + '건');
    result.forEach((row, index) => {
      const original = sorted[index].values;
      for (let column = 0; column < Math.max(row.length, original.length); column++) {
        if (column !== model.trackingColumn && (row[column] ?? '') !== (original[column] ?? '')) throw Error('에이블리 원본 정보 검증 실패: 결과 ' + (index + 1) + '번째 주문의 ' + (column + 1) + '열');
      }
      if (row[model.trackingColumn] !== tracking[index][0]) throw Error('에이블리 송장 순서 검증에 실패했습니다.');
    });
    verifyTrackingPairs(tracking.map(row => [row[0], row[2]]), result.map(row => [row[model.trackingColumn], row[model.nameColumn]]), '에이블리 송장번호–수취인명');
    return { rows: result.length, orderRows: result.length, trackingPairs: result.length };
  }

  function ablyResult(sourceRows, model) {
    const entries = model.entries.slice().sort((a, b) => collator.compare(a.values[model.nameColumn].trim(), b.values[model.nameColumn].trim()) || a.index - b.index);
    const tracking = trackingForOrders(sourceRows, '에이블리', entries.map(entry => entry.values[model.nameColumn]));
    const rows = entries.map((entry, index) => {
      const row = [...entry.values];
      row[model.trackingColumn] = tracking[index]?.[0] ?? '';
      return row;
    });
    validateAbly(sourceRows, model, rows);
    return { rows, rowOrder: entries.map(entry => entry.index) };
  }

  const api = { trackingSelection, ablyOrders, ablyResult, validateAbly, coupangHeaders, coupangWritable, coupangDefaults, coupangOrderHeaders, coupangOrders, coupangResult, validateCoupang, source, required, naverDefaults, naverPreview, naverHeaders, naverOrders, naverResult, validateNaver };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.TrackingData = api;
})();
