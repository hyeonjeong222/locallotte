(() => {
  const navigation = [...document.querySelectorAll('[data-workspace]')];
  document.querySelector('.help-link').addEventListener('click', event => {
    event.preventDefault();
    const help = document.getElementById('temporary-help');
    help.open = true;
    help.scrollIntoView({ behavior: 'smooth', block: 'start' });
    help.querySelector('summary').focus({ preventScroll: true });
  });
  document.querySelector('.skip-link').addEventListener('click', event => {
    event.preventDefault();
    document.getElementById('main-content').focus();
  });
  function showWorkspace() {
    const active = location.hash === '#tracking' ? 'tracking' : 'orders';
    document.querySelectorAll('[data-workspace-panel]').forEach(panel => { panel.hidden = panel.dataset.workspacePanel !== active; });
    navigation.forEach(link => {
      const chosen = link.dataset.workspace === active;
      link.classList.toggle('is-active', chosen);
      if (chosen) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.getElementById('workspace-title').textContent = active === 'tracking' ? '송장입력 파일 변환' : '송장출력 파일접수';
  }
  window.addEventListener('hashchange', () => { showWorkspace(); window.scrollTo(0, 0); });
  showWorkspace();

  const markets = [
    { slot: 'naver', name: '네이버', letter: 'N', en: 'NAVER SMARTSTORE', reader: 0 },
    { slot: 'coupang', name: '쿠팡', letter: 'C', en: 'COUPANG', reader: 1 },
    { slot: 'ably', name: '에이블리', letter: 'A', en: 'ABLY', reader: 2 }
  ];
  const state = Object.fromEntries(['source', ...markets.map(m => m.slot)].map(slot => [slot, { busy: false, file: null, sheets: [], error: '', saved: false, sheet: 0, header: 0, excludeMissing: false }]));
  const el = id => document.getElementById(id);
  const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const sizeLabel = file => file.size < 1048576 ? Math.max(1, Math.ceil(file.size / 1024)) + ' KB' : (file.size / 1048576).toFixed(1) + ' MB';
  let sortedSource = null;
  let inputRevision = 0;
  let naverDownloading = false;
  let coupangDownloading = false;
  let ablyDownloading = false;

  function message(text, error = false) {
    el('tracking-message').textContent = text;
    el('tracking-message').classList.toggle('is-error', error);
  }

  function table(headers, rows, className = '') {
    return '<div class="tablewrap ' + className + '"><table><thead><tr>' + headers.map(h => '<th>' + escape(h) + '</th>').join('') +
      '</tr></thead><tbody>' + (rows.length ? rows.map(row => '<tr>' + headers.map((_, index) => '<td>' + escape(row[index]) + '</td>').join('') + '</tr>').join('') :
        '<tr><td colspan="' + headers.length + '" class="empty">등록된 데이터가 없습니다.</td></tr>') + '</tbody></table></div>';
  }

  function resetExclusions(slot) {
    (slot === 'source' ? markets.map(m => m.slot) : [slot]).forEach(key => { state[key].excludeMissing = false; });
  }

  function selectOrders(slot, names) {
    const market = markets.find(m => m.slot === slot);
    const exceptions = TrackingData.trackingSelection(sortedSource.rows, market.name, names);
    const excludedCount = state[slot].excludeMissing ? exceptions.missing.length : 0;
    const error = exceptions.missing.length && !state[slot].excludeMissing ?
      '송장이 없는 주문 ' + exceptions.missing.length + '건을 확인해 주세요. 파일을 보완하거나 아래에서 제외를 선택할 수 있습니다.' :
      !exceptions.included.length ? '연결할 수 있는 송장이 없습니다. 통합 송장 파일을 확인해 주세요.' : '';
    return { exceptions, excludedCount, error };
  }

  function exclusionNote(result) {
    return result.excludedCount ? ' 송장 없는 주문 ' + result.excludedCount + '건을 제외했습니다.' : '';
  }

  function renderSource() {
    const source = state.source;
    el('tracking-choose').disabled = source.busy;
    el('tracking-choose').textContent = source.busy ? '파일 확인 중…' : source.file ? '다른 파일 선택' : '파일 선택';
    el('tracking-selected').hidden = !source.file;
    el('tracking-filename').textContent = source.file?.name || '';
    el('tracking-file-meta').textContent = source.file ? sizeLabel(source.file) + ' · ' + '새로고침하면 삭제됨' : '';
    el('tracking-remove').disabled = source.busy;
    el('tracking-drop').classList.toggle('has-file', !!source.file);
    const preview = el('tracking-source-preview');
    el('tracking-source-details').hidden = !source.file;
    el('tracking-source-count').textContent = sortedSource ? sortedSource.rows.length + '건' : source.error ? '확인 필요' : '확인 중';
    if (source.error) el('tracking-source-details').open = true;
    preview.hidden = !source.file;
    if (!source.file) { preview.innerHTML = ''; return; }
    if (!sortedSource) {
      preview.innerHTML = '<p class="tracking-parse-error">' + escape(source.error || '파일을 읽고 있습니다…') + '</p>';
      return;
    }
    const counts = markets.map(m => m.name + ' ' + sortedSource.rows.filter(row => row[1].trim() === m.name).length + '건');
    const other = sortedSource.rows.filter(row => !markets.some(m => row[1].trim() === m.name)).length;
    preview.innerHTML = '<div class="resulttop"><div><div class="eyebrow">SORTED TRACKING NUMBERS</div><h2>정렬된 송장 미리보기 <span>' + sortedSource.rows.length + '건</span></h2></div>' +
      '<span class="sort-label">쇼핑몰 ↑ → 수하인명 ↑</span></div>' +
      '<p class="tracking-counts">' + escape(counts.join(' · ')) + (other ? ' · 기타/빈 쇼핑몰 ' + other + '건' : '') + '</p>' +
      table(TrackingData.required, sortedSource.rows.slice(0, 100), 'source-table') +
      '<p class="preview-foot">' + escape(sortedSource.sheetName) + ' · 제목 ' + (sortedSource.headerIndex + 1) + '행 · 같은 이름과 중복 행도 유지합니다.' +
      (sortedSource.rows.length > 100 ? ' 처음 100건만 표시합니다.' : '') +
      (sortedSource.missing ? ' 필수 값이 빈 행 ' + sortedSource.missing + '건이 있습니다.' : '') + '</p>';
  }

  function templatePreview(slot) {
    const item = state[slot];
    if (item.error) return '<p class="tracking-parse-error">' + escape(item.error) + '</p>';
    if (!item.sheets.length) return '';
    const sheet = item.sheets[item.sheet];
    const headers = sheet.rows[item.header] || [];
    let previewRows = sheet.rows;
    let defaultNote = '';
    if (slot === 'naver') {
      try {
        previewRows = TrackingData.naverPreview(sheet.rows, item.header);
        defaultNote = '<p class="naver-fixed-note">주문 행의 배송방법과 택배사에 아래 고정값을 적용한 미리보기입니다.</p>';
      } catch (error) {
        defaultNote = '<p class="tracking-parse-error">' + escape(error.message) + '</p>';
      }
    }
    const count = Math.max(headers.length, ...sheet.rows.slice(item.header + 1, item.header + 7).map(row => row.length));
    const visibleHeaders = Array.from({ length: Math.min(count, 12) }, (_, i) => headers[i] || '빈 열 ' + (i + 1));
    return '<details class="template-preview"><summary>양식 미리보기</summary><div class="template-selectors">' +
      '<label class="field">시트<select data-template-slot="' + slot + '" data-template-kind="sheet">' +
      item.sheets.map((s, i) => '<option value="' + i + '"' + (i === item.sheet ? ' selected' : '') + '>' + escape(s.name) + '</option>').join('') + '</select></label>' +
      '<label class="field">제목 행<select data-template-slot="' + slot + '" data-template-kind="header">' +
      sheet.rows.slice(0, 30).map((row, i) => '<option value="' + i + '"' + (i === item.header ? ' selected' : '') + '>' + (i + 1) + '행 · ' + escape(row.filter(Boolean).slice(0, 2).join(' / ')) + '</option>').join('') +
      '</select></label></div><p class="template-columns">열 이름: ' + escape(headers.map((h, i) => h || '빈 열 ' + (i + 1)).join(' / ')) + '</p>' +
      defaultNote + table(visibleHeaders, previewRows.slice(item.header + 1, item.header + 7), 'template-table') +
      '<p class="preview-foot">최대 12열 · 6행 미리보기. 새로고침하면 등록이 해제됩니다.</p></details>';
  }

  function renderTemplates() {
    const expanded = new Set([...document.querySelectorAll('#tracking-template-cards details[open]')].map(detail => detail.dataset.detailKey));
    el('tracking-template-cards').innerHTML = naverCard() + coupangCard() + ablyCard();
    const results = [naverOutput(), coupangOutput(), ablyOutput()];
    let readyCount = 0;
    let errorCount = 0;
    markets.forEach((market, index) => {
      const card = el('template-drop-' + market.slot).closest('.card');
      const item = state[market.slot];
      const result = results[index];
      const busy = item.busy || (state.source.busy && item.file);
      const ready = !!result.rows && !busy;
      const invalid = !busy && !!item.file && (!!item.error || (!!sortedSource && !!result.error));
      const status = ready ? 'ready' : invalid ? 'error' : busy ? 'busy' : 'waiting';
      if (ready) readyCount++;
      if (invalid) errorCount++;
      card.dataset.state = status;
      const badge = document.createElement('span');
      badge.className = 'state-pill ' + status;
      badge.textContent = ready ? '다운로드 가능' : invalid ? '확인 필요' : busy ? '확인 중' : item.file ? '송장 대기' : '등록 대기';
      card.querySelector('.cardtop').append(badge);
      if (result.exceptions?.missing.length) {
        const section = document.createElement('div');
        section.className = 'tracking-exceptions';
        section.innerHTML = '<strong>송장 없는 주문 ' + result.exceptions.missing.length + '건</strong>' +
          '<p>등록한 주문 ' + result.exceptions.total + '건 중 ' + result.exceptions.included.length + '건을 연결할 수 있습니다.</p>' +
          '<details class="exception-list"><summary>대상 이름과 건수 확인</summary>' +
          table(['수취인명', '송장 없는 주문'], result.exceptions.groups.map(group => [group.name, group.count + '건'])) + '</details>';
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.id = 'exclude-missing-' + market.slot;
        checkbox.checked = item.excludeMissing;
        checkbox.disabled = !!busy;
        checkbox.onchange = () => {
          item.excludeMissing = checkbox.checked;
          inputRevision++;
          renderTemplates();
          el('exclude-missing-' + market.slot)?.focus();
        };
        const labelText = document.createElement('span');
        labelText.textContent = '송장 없는 주문을 결과 파일에서 제외';
        label.append(checkbox, labelText);
        section.append(label);
        if (item.excludeMissing) {
          const note = document.createElement('p');
          note.textContent = result.exceptions.missing.length + '건 제외 선택됨 · 출력 ' + result.exceptions.included.length + '건';
          section.append(note);
        }
        card.querySelector('.output-waiting').after(section);
      }
      if (ready) {
        const unused = sortedSource.rows.filter(row => row[1].trim() === market.name).length - result.rows.length;
        const scope = document.createElement('p');
        scope.className = 'tracking-scope-note';
        scope.textContent = '2번 주문 ' + result.rows.length + '건 기준 · 남는 송장 ' + unused + '건 제외';
        card.querySelector('.output-waiting').after(scope);
      }
      const rules = card.querySelector('.naver-fixed-values');
      if (rules) {
        const details = document.createElement('details');
        details.className = 'output-rules';
        const summary = document.createElement('summary');
        summary.textContent = '출력 규칙 · 고정값 보기';
        details.append(summary, rules);
        card.append(details);
      }
      const verification = card.querySelector(':scope > .naver-fixed-values[role="status"]');
      if (verification) {
        const details = document.createElement('details');
        details.className = 'verification-details';
        const summary = document.createElement('summary');
        summary.textContent = '검증 통과 · ' + result.rows.length + '건 일치';
        verification.replaceWith(details);
        details.append(summary, verification);
      }
      card.querySelectorAll('details').forEach((detail, detailIndex) => {
        detail.dataset.detailKey = market.slot + ':' + (detail.classList.contains('output-rules') ? 'rules' : detail.classList.contains('verification-details') ? 'verification' : detailIndex);
        detail.open = expanded.has(detail.dataset.detailKey);
      });
      card.querySelectorAll('.tablewrap').forEach(table => { table.tabIndex = 0; table.setAttribute('aria-label', market.name + ' 미리보기, 가로로 스크롤할 수 있습니다'); });
    });
    el('tracking-total').textContent = state.source.busy ? '확인 중' : sortedSource ? sortedSource.rows.length + '건' : state.source.error ? '확인 필요' : '등록 전';
    el('tracking-ready').textContent = readyCount + '개 쇼핑몰';
    el('tracking-next').textContent = state.source.error ? '통합 송장 파일을 확인해 주세요' : !sortedSource ? '통합 송장 파일을 등록해 주세요' : errorCount ? errorCount + '개 쇼핑몰의 안내를 확인해 주세요' : readyCount ? '검증된 파일을 다운로드하세요' : '필요한 쇼핑몰 파일을 등록해 주세요';
    el('tracking-next').parentElement.classList.toggle('needs-attention', !!state.source.error || errorCount > 0);
    markets.forEach(m => bindUpload(m.slot, el('template-drop-' + m.slot), el('template-choose-' + m.slot), el('template-input-' + m.slot)));
    el('naver-download').onclick = downloadNaver;
    el('coupang-download').onclick = downloadCoupang;
    el('ably-download').onclick = downloadAbly;
    document.querySelectorAll('[data-template-remove]').forEach(button => button.onclick = () => remove(button.dataset.templateRemove));
    document.querySelectorAll('[data-template-kind]').forEach(select => select.onchange = () => {
      const item = state[select.dataset.templateSlot];
      item[select.dataset.templateKind] = +select.value;
      if (select.dataset.templateKind === 'sheet') item.header = 0;
      renderTemplates();
      el('template-drop-' + select.dataset.templateSlot).parentElement.querySelector('details').open = true;
    });
  }

  function naverOutput() {
    const item = state.naver;
    if (item.busy || state.source.busy) return { error: '파일을 확인하고 있습니다…' };
    if (!item.file) return { error: '상품주문번호와 수취인명이 들어 있는 파일을 등록해 주세요.' };
    if (item.error) return { error: item.error };
    if (!sortedSource) return { error: '통합 송장 파일을 등록하고 정렬 결과를 확인해 주세요.' };
    let selection;
    try {
      const originalOrders = TrackingData.naverOrders(item.sheets);
      const sourceRows = sortedSource.rows;
      selection = selectOrders('naver', originalOrders.map(row => row[1]));
      if (selection.error) return selection;
      const orders = selection.exceptions.included.map(index => originalOrders[index]);
      const rows = TrackingData.naverResult(sourceRows, orders);
      return { ...selection, rows, orders, sourceRows, validation: TrackingData.validateNaver(sourceRows, orders, rows) };
    }
    catch (error) { return { ...selection, error: error.message }; }
  }

  function naverCard() {
    const item = state.naver;
    const result = naverOutput();
    let preview = '';
    if (item.file && !item.error && !item.busy) {
      const rows = TrackingData.naverOrders(item.sheets);
      preview = '<details class="template-preview"><summary>등록한 주문 ' + rows.length + '건 보기</summary>' +
        table(['상품주문번호', '수취인명'], rows.slice(0, 6)) + '</details>';
    }
    return '<article class="card output-card"><div class="cardtop"><div class="logo market-naver">N</div><div><div class="cardtitle">네이버</div><div class="sub">NAVER SMARTSTORE</div></div></div>' +
      '<p class="output-kind">출력 양식: 스마트스토어 발송처리.xlsx</p>' +
      '<div class="naver-fixed-values"><strong>결과 파일에 채울 내용</strong><p>상품주문번호 · 배송방법 · 택배사 · 송장번호 · 수취인명</p><dl><div><dt>배송방법</dt><dd>택배,등기,소포</dd></div><div><dt>택배사</dt><dd>롯데택배</dd></div></dl></div>' +
      '<div class="template-drop" id="template-drop-naver"><p>상품주문번호·수취인명이 있는 파일</p><button type="button" id="template-choose-naver"' + (item.busy ? ' disabled' : '') + '>' +
      (item.busy ? '파일 확인 중…' : item.file ? '주문 정보 파일 교체' : '주문 정보 파일 등록') + '</button>' +
      '<input type="file" hidden accept=".xlsx,.csv" id="template-input-naver" aria-label="네이버 상품주문번호·수취인명 파일"><small>.xlsx · .csv / 최대 30MB<br>암호 파일 비밀번호: 0000</small></div>' +
      (item.file ? '<div class="template-file"><strong>' + escape(item.file.name) + '</strong><small>새로고침하면 삭제됨</small><button class="textbtn" type="button" data-template-remove="naver"' + (item.busy ? ' disabled' : '') + '>등록 해제</button></div>' + preview : '') +
      '<p class="output-waiting">' + escape(result.error || result.rows.length + '건 · 수취인명 오름차순 정렬 완료') + '</p>' +
      (result.validation ? '<div class="naver-fixed-values" role="status"><strong>원본 대조 검증 통과</strong><p>상품주문번호–수취인명: ' + result.validation.orderPairs + '건 일치<br>송장번호–수취인명: ' + result.validation.trackingPairs + '건 일치<br>행 수·정렬·배송방법·택배사 일치</p><p>같은 이름은 각 원본의 순서를 유지합니다.<br>다운로드 시 생성된 엑셀도 다시 검증합니다.</p></div>' : '') +
      (result.rows ? '<details class="template-preview"><summary>네이버 결과 미리보기</summary>' + table(TrackingData.naverHeaders, result.rows.slice(0, 6)) + '</details>' : '') +
      '<button type="button" id="naver-download"' + (!result.rows || naverDownloading ? ' disabled' : '') + '>' + (naverDownloading ? '결과 파일 검증 중…' : '↓　검증 후 네이버 파일 다운로드') + '</button></article>';
  }

  async function downloadNaver() {
    if (naverDownloading) return;
    const result = naverOutput();
    if (!result.rows) return message(result.error, true);
    const revision = inputRevision;
    naverDownloading = true;
    renderTemplates();
    try {
      const bytes = Uint8Array.from(atob(NAVER_TEMPLATE_BASE64), char => char.charCodeAt(0));
      const blob = await buildWorkbook(bytes, result.rows, 5);
      const sheets = await readFile(new File([blob], '네이버_검증.xlsx'), 0);
      if (sheets.length !== 1 || JSON.stringify(sheets[0].rows[0]) !== JSON.stringify(TrackingData.naverHeaders)) {
        throw Error('생성된 네이버 파일의 출력 열 검증에 실패했습니다.');
      }
      TrackingData.validateNaver(result.sourceRows, result.orders, sheets[0].rows.slice(1));
      if (revision !== inputRevision) throw Error('검증 중 등록 파일이 변경되었습니다. 새 파일로 다시 다운로드해 주세요.');
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = '스마트스토어_발송처리_' + new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()) + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      message('상품주문번호–수취인명, 송장번호–수취인명 검증을 통과한 네이버 파일 ' + result.rows.length + '건을 다운로드했습니다.' + exclusionNote(result));
    } catch (error) { message(error.message, true); }
    finally { naverDownloading = false; renderTemplates(); }
  }

  function coupangOutput() {
    const item = state.coupang;
    if (item.busy || state.source.busy) return { error: '파일을 확인하고 있습니다…' };
    if (!item.file) return { error: '쿠팡 주문 정보 파일을 등록해 주세요.' };
    if (item.error) return { error: item.error };
    if (!sortedSource) return { error: '통합 송장 파일을 등록해 주세요.' };
    let selection;
    try {
      const originalOrders = TrackingData.coupangOrders(item.sheets);
      const sourceRows = sortedSource.rows;
      selection = selectOrders('coupang', originalOrders.map(row => row[4]));
      if (selection.error) return selection;
      const orders = selection.exceptions.included.map(index => originalOrders[index]);
      const rows = TrackingData.coupangResult(sourceRows, orders);
      return { ...selection, rows, orders, sourceRows, validation: TrackingData.validateCoupang(sourceRows, orders, rows) };
    } catch (error) { return { ...selection, error: error.message }; }
  }

  function coupangCard() {
    const item = state.coupang;
    const result = coupangOutput();
    let preview = '';
    if (item.file && !item.error && !item.busy) {
      const orders = TrackingData.coupangOrders(item.sheets);
      preview = '<details class="template-preview"><summary>등록한 주문 ' + orders.length + '건 보기</summary>' + table(TrackingData.coupangOrderHeaders, orders.slice(0, 6)) + '</details>';
    }
    const resultColumns = TrackingData.coupangWritable.map(name => TrackingData.coupangHeaders.indexOf(name));
    return '<article class="card output-card"><div class="cardtop"><div class="logo market-coupang">C</div><div><div class="cardtitle">쿠팡</div><div class="sub">COUPANG</div></div></div>' +
      '<p class="output-kind">출력 양식: formV4.xlsx</p>' +
      '<div class="naver-fixed-values"><strong>빨간색 8개 항목만 입력</strong><p>' + escape(TrackingData.coupangWritable.join(' · ')) + '</p><dl><div><dt>택배사</dt><dd>롯데택배</dd></div><div><dt>분리배송</dt><dd>N</dd></div></dl></div>' +
      '<div class="template-drop" id="template-drop-coupang"><p>쿠팡 주문 정보 파일</p><button type="button" id="template-choose-coupang"' + (item.busy ? ' disabled' : '') + '>' +
      (item.busy ? '파일 확인 중…' : item.file ? '주문 정보 파일 교체' : '주문 정보 파일 등록') + '</button>' +
      '<input type="file" hidden accept=".xlsx,.csv" id="template-input-coupang" aria-label="쿠팡 주문 정보 파일"><small>.xlsx · .csv / 최대 30MB<br>번호·묶음배송번호·주문번호·옵션ID·수취인이름</small></div>' +
      (item.file ? '<div class="template-file"><strong>' + escape(item.file.name) + '</strong><small>새로고침하면 삭제됨</small><button class="textbtn" type="button" data-template-remove="coupang"' + (item.busy ? ' disabled' : '') + '>등록 해제</button></div>' + preview : '') +
      '<p class="output-waiting">' + escape(result.error || result.rows.length + '건 · 수취인이름 오름차순 정렬 완료') + '</p>' +
      (result.validation ? '<div class="naver-fixed-values" role="status"><strong>원본 대조 검증 통과</strong><p>주문 정보–수취인이름: ' + result.validation.orderRows + '건 일치<br>송장번호–수취인이름: ' + result.validation.trackingPairs + '건 일치</p><p>같은 이름은 각 원본 순서 유지 · 나머지 열은 빈칸 유지<br>다운로드 시 생성된 엑셀도 다시 검증합니다.</p></div>' : '') +
      (result.rows ? '<details class="template-preview"><summary>쿠팡 결과 미리보기</summary>' + table(TrackingData.coupangWritable, result.rows.slice(0, 6).map(row => resultColumns.map(column => row[column]))) + '</details>' : '') +
      '<button type="button" id="coupang-download"' + (!result.rows || coupangDownloading ? ' disabled' : '') + '>' + (coupangDownloading ? '결과 파일 검증 중…' : '↓　검증 후 쿠팡 파일 다운로드') + '</button></article>';
  }

  async function downloadCoupang() {
    if (coupangDownloading) return;
    const result = coupangOutput();
    if (!result.rows) return message(result.error, true);
    const revision = inputRevision;
    coupangDownloading = true;
    renderTemplates();
    try {
      const bytes = Uint8Array.from(atob(COUPANG_TEMPLATE_BASE64), char => char.charCodeAt(0));
      const blob = await buildWorkbook(bytes, result.rows, TrackingData.coupangHeaders.length);
      const sheets = await readFile(new File([blob], '쿠팡_검증.xlsx'), 1);
      if (sheets.length !== 1 || JSON.stringify(sheets[0].rows[0]) !== JSON.stringify(TrackingData.coupangHeaders)) {
        throw Error('생성된 쿠팡 파일의 출력 열 검증에 실패했습니다.');
      }
      TrackingData.validateCoupang(result.sourceRows, result.orders, sheets[0].rows.slice(1));
      if (revision !== inputRevision) throw Error('검증 중 등록 파일이 변경되었습니다. 새 파일로 다시 다운로드해 주세요.');
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = '쿠팡_발송처리_' + new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()) + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      message('주문 정보·송장번호·수취인이름 검증을 통과한 쿠팡 파일 ' + result.rows.length + '건을 다운로드했습니다.' + exclusionNote(result));
    } catch (error) { message(error.message, true); }
    finally { coupangDownloading = false; renderTemplates(); }
  }

  function ablyOutput() {
    const item = state.ably;
    if (item.busy || state.source.busy) return { error: '파일을 확인하고 있습니다…' };
    if (!item.file) return { error: '에이블리 발송 관리 파일을 등록해 주세요.' };
    if (item.error) return { error: item.error };
    if (!sortedSource) return { error: '통합 송장 파일을 등록해 주세요.' };
    let selection;
    try {
      const originalModel = TrackingData.ablyOrders(item.sheets);
      const sourceRows = sortedSource.rows;
      selection = selectOrders('ably', originalModel.entries.map(entry => entry.values[originalModel.nameColumn]));
      if (selection.error) return selection;
      const model = { ...originalModel, entries: selection.exceptions.included.map(index => originalModel.entries[index]),
        excludedEntries: selection.exceptions.missing.map(entry => originalModel.entries[entry.index]) };
      const result = TrackingData.ablyResult(sourceRows, model);
      return { ...selection, ...result, model, sourceRows, validation: TrackingData.validateAbly(sourceRows, model, result.rows) };
    } catch (error) { return { ...selection, error: error.message }; }
  }

  function ablyCard() {
    const item = state.ably;
    const result = ablyOutput();
    let preview = '';
    if (item.file && !item.error && !item.busy) {
      const model = TrackingData.ablyOrders(item.sheets);
      preview = '<details class="template-preview"><summary>등록한 주문 ' + model.entries.length + '건 보기</summary>' + table(model.headers, model.entries.slice(0, 6).map(entry => entry.values)) + '</details>';
    }
    return '<article class="card output-card"><div class="cardtop"><div class="logo market-ably">A</div><div><div class="cardtitle">에이블리</div><div class="sub">ABLY</div></div></div>' +
      '<p class="output-kind">등록한 발송 관리 파일 그대로 출력</p>' +
      '<div class="naver-fixed-values"><strong>수취인명 정렬 후 송장번호만 입력</strong><p>모든 열·안내 시트·서식을 유지합니다.<br>택배사와 택배사 코드도 원본 그대로입니다.<br>같은 이름은 각 원본의 순서를 유지합니다.</p></div>' +
      '<div class="template-drop" id="template-drop-ably"><p>에이블리 발송 관리 파일</p><button type="button" id="template-choose-ably"' + (item.busy ? ' disabled' : '') + '>' +
      (item.busy ? '파일 확인 중…' : item.file ? '발송 관리 파일 교체' : '발송 관리 파일 등록') + '</button>' +
      '<input type="file" hidden accept=".xlsx" id="template-input-ably" aria-label="에이블리 발송 관리 파일"><small>.xlsx / 최대 30MB</small></div>' +
      (item.file ? '<div class="template-file"><strong>' + escape(item.file.name) + '</strong><small>새로고침하면 삭제됨</small><button class="textbtn" type="button" data-template-remove="ably"' + (item.busy ? ' disabled' : '') + '>등록 해제</button></div>' + preview : '') +
      '<p class="output-waiting">' + escape(result.error || result.rows.length + '건 · 수취인명 오름차순 정렬 완료') + '</p>' +
      (result.validation ? '<div class="naver-fixed-values" role="status"><strong>원본 대조 검증 통과</strong><p>송장번호 외 모든 주문 정보 유지<br>송장번호–수취인명: ' + result.validation.rows + '건 일치<br>다운로드 시 생성된 엑셀도 다시 검증합니다.</p></div>' : '') +
      (result.rows ? '<details class="template-preview"><summary>에이블리 결과 미리보기</summary>' + table(result.model.headers, result.rows.slice(0, 6)) + '</details>' : '') +
      '<button type="button" id="ably-download"' + (!result.rows || ablyDownloading ? ' disabled' : '') + '>' + (ablyDownloading ? '결과 파일 검증 중…' : '↓　검증 후 에이블리 파일 다운로드') + '</button></article>';
  }

  async function downloadAbly() {
    if (ablyDownloading) return;
    const result = ablyOutput();
    if (!result.rows) return message(result.error, true);
    const originalFile = state.ably.file;
    const originalSheets = state.ably.sheets;
    const revision = inputRevision;
    ablyDownloading = true;
    renderTemplates();
    try {
      const blob = await buildAblyWorkbook(await originalFile.arrayBuffer(), result.model, result);
      const sheets = await readFile(new File([blob], '에이블리_검증.xlsx'), 2);
      const outputModel = TrackingData.ablyOrders(sheets);
      TrackingData.validateAbly(result.sourceRows, result.model, outputModel.entries.map(entry => entry.values));
      if (sheets.length !== originalSheets.length) throw Error('에이블리 시트 수 검증에 실패했습니다.');
      originalSheets.forEach((sheet, index) => {
        let expectedRows = sheet.rows.map(row => [...row]);
        if (sheet.name === result.model.sheetName) {
          result.model.entries.forEach((entry, rowIndex) => { expectedRows[entry.index] = result.rows[rowIndex]; });
          const excluded = new Set(result.model.excludedEntries.map(entry => entry.index));
          expectedRows = expectedRows.filter((_, rowIndex) => !excluded.has(rowIndex));
        }
        if (sheets[index].name !== sheet.name || JSON.stringify(sheets[index].rows) !== JSON.stringify(expectedRows)) throw Error('에이블리 원본 시트·행 보존 검증에 실패했습니다.');
      });
      if (revision !== inputRevision) throw Error('검증 중 등록 파일이 변경되었습니다. 새 파일로 다시 다운로드해 주세요.');
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = originalFile.name.replace(/\.xlsx$/i, '') + '_송장입력.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      message('원본 정보·송장번호·수취인명 검증을 통과한 에이블리 파일 ' + result.rows.length + '건을 다운로드했습니다.' + exclusionNote(result));
    } catch (error) { message(error.message, true); }
    finally { ablyDownloading = false; renderTemplates(); }
  }

  function render() { renderSource(); renderTemplates(); }

  async function inspect(slot, file, saved) {
    const item = state[slot];
    item.file = file;
    item.saved = saved;
    item.sheets = [];
    item.error = '';
    item.sheet = 0;
    item.header = 0;
    if (slot === 'source') sortedSource = null;
    try {
      if (slot === 'ably' && !/\.xlsx$/i.test(file.name)) throw Error('원본 시트와 서식을 유지하려면 에이블리 .xlsx 파일을 등록해 주세요.');
      if (/\.xls$/i.test(file.name)) throw Error('구형 .xls 파일을 등록했습니다. 미리보기는 .xlsx 또는 .csv로 저장한 파일에서 지원합니다. 새로고침하면 등록이 해제됩니다.');
      item.sheets = await readFile(file, markets.find(m => m.slot === slot)?.reader ?? 3);
      if (slot === 'source') sortedSource = TrackingData.source(item.sheets);
      if (slot === 'naver') TrackingData.naverOrders(item.sheets);
      if (slot === 'coupang') TrackingData.coupangOrders(item.sheets);
      if (slot === 'ably') TrackingData.ablyOrders(item.sheets);
    } catch (error) {
      item.error = error.message;
    }
  }

  async function upload(slot, list) {
    if (!list.length || state[slot].busy) return;
    if (list.length !== 1) return message('한 칸에는 파일 1개만 등록해 주세요.', true);
    const file = list[0];
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return message('엑셀(.xlsx, .xls) 또는 CSV(.csv) 파일을 선택해 주세요.', true);
    if (!file.size || file.size > 30 * 1024 * 1024) return message('내용이 있는 30MB 이하 파일을 선택해 주세요.', true);
    resetExclusions(slot);
    state[slot].busy = true;
    inputRevision++;
    render();
    message('파일을 등록하고 있습니다…');
    try {
      const snapshot = new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
      await inspect(slot, snapshot, false);
      message('브라우저에 파일을 등록했습니다. 새로고침하면 삭제됩니다. ' +
        (state[slot].error || (slot === 'source' ? '쇼핑몰 → 수하인명 순으로 정렬했습니다.' : '양식 미리보기를 확인할 수 있습니다.')), !!state[slot].error);
    } catch (error) { message(error.message, true); }
    finally { state[slot].busy = false; render(); }
  }

  async function remove(slot) {
    if (state[slot].busy) return;
    resetExclusions(slot);
    state[slot].busy = true;
    inputRevision++;
    render();
    try {
      Object.assign(state[slot], { file: null, sheets: [], error: '', saved: false, sheet: 0, header: 0 });
      if (slot === 'source') sortedSource = null;
      message('파일 등록을 해제했습니다.');
    } catch (error) { message(error.message, true); }
    finally { state[slot].busy = false; render(); }
  }

  function bindUpload(slot, drop, choose, input) {
    choose.onclick = () => input.click();
    input.onchange = () => { const list = [...input.files]; input.value = ''; upload(slot, list); };
    let depth = 0;
    drop.ondragenter = event => { event.preventDefault(); depth++; drop.classList.add('drag'); };
    drop.ondragover = event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; };
    drop.ondragleave = () => { if (--depth <= 0) { depth = 0; drop.classList.remove('drag'); } };
    drop.ondrop = event => { event.preventDefault(); depth = 0; drop.classList.remove('drag'); upload(slot, [...event.dataTransfer.files]); };
  }

  bindUpload('source', el('tracking-drop'), el('tracking-choose'), el('tracking-input'));
  el('tracking-remove').onclick = () => remove('source');
  render();

  el('tracking-storage-note').textContent = '등록한 모든 파일은 새로고침하면 사라집니다. 확인이 필요한 파일은 아래 문제 파일 전달 영역에 올려주세요.';
})();

// English captions belong to the screen only, never to imported data or exports.
(() => {
  const captions = new Map(Object.entries({
    '작업 화면으로 바로가기': 'Skip to workspace',
    '매일의 발송을 간편하게': 'Make everyday shipping easier',
    '작업 선택': 'Choose a task',
    '송장출력 파일접수': 'Upload files for shipping labels',
    '송장입력 파일 변환': 'Convert tracking number files',
    '문제 파일 전달': 'Send a file for support',
    '내 컴퓨터에서 처리': 'Processed on this computer',
    '파일은 새로고침하면 초기화됩니다.': 'Refreshing clears uploaded files.',
    '새로고침하면 등록한 파일이 지워져요. 작업을 마친 뒤 결과를 다운로드해 주세요. 컴퓨터의 원본 파일은 그대로 유지됩니다.': 'Download your results before refreshing. Refreshing clears uploads; original files on your computer stay unchanged.',
    '롯데택배 접수 준비': 'Prepare shipments for Lotte',
    '쇼핑몰 발송 처리': 'Update marketplace shipments',
    '쇼핑몰 주문 파일을 올리면 롯데 접수용 엑셀 하나로 모아드려요.': 'Upload marketplace orders to create one Excel file for Lotte shipping.',
    '통합 송장과 쇼핑몰별 파일을 올리고, 검증을 마친 발송 파일을 받으세요.': 'Upload the combined tracking file and marketplace files, then download the verified results.',
    '등록한 쇼핑몰': 'Marketplaces uploaded',
    '변환할 주문': 'Orders to convert',
    '다음 할 일': 'Next step',
    '주문 파일을 등록해 주세요': 'Upload your order files',
    '배송 정보가 포함된 2번용 파일도 사용할 수 있습니다. 주문번호·이름만 있는 파일은 배송 정보가 포함된 전체 주문 파일로 등록해 주세요.': 'Step 2 files can also be used if they include shipping details. If your file contains only order IDs and names, upload the full order file with shipping details.',
    '1번 택배 접수에 필요한 배송 정보가 없거나 열을 구분할 수 없습니다. 아래 열 연결을 확인하고, 주문번호와 이름만 있는 파일이라면 배송 정보가 포함된 전체 주문 파일을 등록해 주세요.': 'Shipping details are missing or column mapping is ambiguous. Check the mapping below. If your file only contains order IDs and names, upload the full order file with shipping details.',
    '열 연결을 확인해 주세요': 'Check the column mapping',
    '미리보기 확인 후 다운로드하세요': 'Review the preview, then download',
    '쇼핑몰 주문 파일 등록': 'Upload marketplace orders',
    '필요한 쇼핑몰만 등록하세요': 'Upload only the marketplaces you need',
    '등록 대기': 'Awaiting upload',
    '등록 완료': 'Uploaded',
    '등록 실패': 'Upload failed',
    '확인 필요': 'Needs attention',
    '확인 중': 'Checking',
    '등록 전': 'Not uploaded',
    '송장 대기': 'Awaiting tracking file',
    '다운로드 가능': 'Ready to download',
    '＋파일 선택 또는 끌어놓기암호 자동 해제 · .xlsx · .csv': 'Choose a file or drag it here. Password unlocked automatically.',
    '＋파일 선택 또는 끌어놓기.xlsx · .csv 지원': 'Choose a file or drag it here. Supports .xlsx and .csv.',
    '비밀번호는 반드시 0000으로 지정해 주세요.': 'Please set the file password to 0000 before uploading.',
    '아직 등록된 파일이 없어요': 'No file uploaded yet',
    '파일을 읽고 있습니다…': 'Reading the file…',
    '파일을 확인하고 있습니다…': 'Checking the file…',
    '파일 확인 중…': 'Checking file…',
    '필수 열 확인이 필요해요': 'Check the required columns',
    '자동 연결됨 · 필요할 때 펼쳐보세요': 'Mapped automatically. Expand to review.',
    '지정 열만 고정 연결합니다. 중복 제거·합배송·자동 보정 없이 원본 값을 복사합니다. 배송메시지까지 원문 그대로 가져옵니다.': 'Copies the specified columns and delivery messages unchanged. No deduplication, parcel grouping, or automatic corrections.',
    '지정한 열만 원본 순서대로 복사합니다. 중복·빈 값·수량을 임의로 변경하지 않습니다.': 'Copies the specified columns in their original order. Duplicates, blanks, and quantities stay unchanged.',
    '2 · 결과 확인': '2 · Review results',
    '배송메시지까지 원문 그대로 가져옵니다.': 'Includes the original delivery instructions.',
    '접수 엑셀 다운로드 ↓': 'Download Lotte shipping Excel ↓',
    '주문 파일을 등록하면 결과를 확인할 수 있어요.쇼핑몰별 주문을 위 등록 칸에 올려주세요.': 'Upload your marketplace order files above to preview the results.',
    '주문 파일 모두 비우기': 'Clear all order files',
    '파일 등록 → 결과 확인 → 다운로드': 'Upload → Review → Download',
    '파일 등록 → 지정 열 확인 → 결과 다운로드': 'Upload → Check columns → Download',
    '다운로드했습니다. 롯데 접수 화면에서 최종 확인 후 등록해 주세요.': 'Downloaded. Review the file in the Lotte shipping portal before submitting.',
    '주문 변환은 이렇게 처리해요': 'How order conversion works',
    '롯데 고정 양식': 'Lotte template',
    '9개 열과 원본 양식을 유지합니다.': 'Keeps the nine columns and template formatting.',
    '주문 내용 그대로': 'Original order data',
    '원본 순서·중복·빈칸을 유지합니다. 합포장은 롯데 접수 화면에서 설정합니다.': 'Keeps the original order, duplicates, and blanks. Configure combined shipping in the Lotte portal.',
    '배송메시지도 함께': 'Delivery instructions included',
    '네이버·쿠팡의 배송메세지, 에이블리의 배송 메모를 가져옵니다.': 'Copies delivery instructions from Naver, Coupang, and Ably.',
    '통합 송장': 'Combined tracking file',
    '통합 송장 파일 등록': 'Upload combined tracking file',
    '통합 송장 파일을 등록해 주세요': 'Upload the combined tracking file',
    '통합 송장 파일을 확인해 주세요': 'Check the combined tracking file',
    '검증된 파일을 다운로드하세요': 'Download the verified files',
    '필요한 쇼핑몰 파일을 등록해 주세요': 'Upload the marketplace files you need',
    '롯데에서 받은 송장 파일 1개': 'One tracking file received from Lotte',
    '통합 송장 파일을 여기에 놓아주세요': 'Drop your combined tracking file here',
    '운송장번호 · 쇼핑몰 · 수하인명 열이 있는 파일': 'Required columns: tracking number, marketplace, and recipient name',
    '.xlsx · .csv / 최대 30MB': '.xlsx or .csv / up to 30 MB',
    '.xlsx / 최대 30MB': '.xlsx / up to 30 MB',
    '파일 선택': 'Choose file',
    '다른 파일 선택': 'Choose another file',
    '등록 해제': 'Remove file',
    '새로고침하면 삭제됨': 'Cleared on refresh',
    '통합 송장 미리보기': 'Preview combined tracking file',
    '쇼핑몰 파일 등록 · 다운로드': 'Upload marketplace files · Download',
    '등록하면 자동으로 검증합니다': 'Files are checked automatically after upload',
    '2번에 등록한 주문만 출력합니다. 통합 송장이 더 많으면 같은 쇼핑몰·수취인명의 송장만 순서대로 사용하고 나머지는 제외합니다.': 'Only orders uploaded in step 2 are exported. Matching tracking rows are used in order by marketplace and recipient name; surplus rows are excluded.',
    '같은 이름은 각 원본의 순서를 유지하며, 2번 주문 수만큼 앞에서부터 사용합니다.': 'Tied names keep their original order. Use the first matching tracking rows, up to the number of orders in step 2.',
    '송장 연결 시 이름 앞뒤 공백만 제외해 비교하며, 출력 파일의 이름은 원본 그대로 유지합니다.': 'Matching ignores leading and trailing whitespace in recipient names. Output names stay exactly as provided.',
    '출력 양식: 스마트스토어 발송처리.xlsx': 'Output: Naver Smartstore shipping template',
    '출력 양식: formV4.xlsx': 'Output template: formV4.xlsx',
    '등록한 발송 관리 파일 그대로 출력': 'Output keeps your uploaded Ably workbook',
    '결과 파일에 채울 내용': 'Fields filled in the output',
    '상품주문번호 · 배송방법 · 택배사 · 송장번호 · 수취인명': 'Product order ID · Shipping method · Courier · Tracking number · Recipient',
    '상품주문번호·수취인명이 있는 파일': 'File with product order IDs and recipient names',
    '쿠팡 주문 정보 파일': 'Coupang order information file',
    '에이블리 발송 관리 파일': 'Ably shipment management file',
    '주문 정보 파일 등록': 'Upload order information',
    '주문 정보 파일 교체': 'Replace order information',
    '발송 관리 파일 등록': 'Upload shipment file',
    '발송 관리 파일 교체': 'Replace shipment file',
    '.xlsx · .csv / 최대 30MB암호 파일 비밀번호: 0000': '.xlsx or .csv / up to 30 MB. Password: 0000',
    '.xlsx · .csv / 최대 30MB번호·묶음배송번호·주문번호·옵션ID·수취인이름': '.xlsx or .csv / up to 30 MB. Required: No., shipment group ID, order ID, option ID, recipient name.',
    '상품주문번호와 수취인명이 들어 있는 파일을 등록해 주세요.': 'Upload a file containing product order IDs and recipient names.',
    '쿠팡 주문 정보 파일을 등록해 주세요.': 'Upload your Coupang order information file.',
    '에이블리 발송 관리 파일을 등록해 주세요.': 'Upload your Ably shipment management file.',
    '통합 송장 파일을 등록해 주세요.': 'Upload the combined tracking file.',
    '통합 송장 파일을 등록하고 정렬 결과를 확인해 주세요.': 'Upload the combined tracking file and check the sorted preview.',
    '↓ 검증 후 네이버 파일 다운로드': '↓ Verify & download Naver file',
    '↓ 검증 후 쿠팡 파일 다운로드': '↓ Verify & download Coupang file',
    '↓ 검증 후 에이블리 파일 다운로드': '↓ Verify & download Ably file',
    '결과 파일 검증 중…': 'Verifying the output file…',
    '원본 대조 검증 통과': 'Matches the original data',
    '네이버 결과 미리보기': 'Preview Naver output',
    '쿠팡 결과 미리보기': 'Preview Coupang output',
    '에이블리 결과 미리보기': 'Preview Ably output',
    '출력 규칙 · 고정값 보기': 'View output rules and fixed values',
    '빨간색 8개 항목만 입력': 'Only the eight red fields are filled',
    '번호 · 묶음배송번호 · 주문번호 · 택배사 · 운송장번호 · 분리배송 Y/N · 옵션ID · 수취인이름': 'No. · Shipment group ID · Order ID · Courier · Tracking number · Split shipment Y/N · Option ID · Recipient name',
    '수취인명 정렬 후 송장번호만 입력': 'Sort by recipient name and fill tracking numbers only',
    '모든 열·안내 시트·서식을 유지합니다.택배사와 택배사 코드도 원본 그대로입니다.같은 이름은 각 원본의 순서를 유지합니다.': 'Keeps all columns, instruction sheets, formatting, and courier details. Tied names keep their original order.',
    '같은 이름은 각 원본의 순서를 유지합니다.다운로드 시 생성된 엑셀도 다시 검증합니다.': 'Tied names keep their original order. The generated Excel file is checked again before download.',
    '같은 이름은 각 원본 순서 유지 · 나머지 열은 빈칸 유지다운로드 시 생성된 엑셀도 다시 검증합니다.': 'Tied names keep their original order. Other columns stay blank. The generated Excel file is checked again.',
    '송장 연결과 검증 기준 보기': 'View tracking matching and validation rules',
    '수취인명 오름차순': 'Recipient names in ascending order',
    '같은 이름은 각 원본의 순서를 유지합니다.': 'Tied names keep their original order in each file.',
    '결과를 다시 검증': 'Output verification',
    '주문 정보·이름·송장번호를 원본과 대조하고, 실제 생성한 엑셀도 확인합니다.': 'Checks order details, names, and tracking numbers against the source, then verifies the generated Excel file.',
    '쇼핑몰에 맞는 출력': 'Marketplace-specific output',
    '네이버·쿠팡은 지정 양식, 에이블리는 원본 파일의 시트와 서식을 유지합니다.': 'Naver and Coupang use fixed templates. Ably keeps the sheets and formatting of the original file.',
    '등록한 모든 파일은 새로고침하면 사라집니다. 확인이 필요한 파일은 아래 문제 파일 전달 영역에 올려주세요.': 'Refreshing clears all uploads. Use the support uploader below to share a file for troubleshooting.',
    '문제 파일 전달 채팅 확인용 임시 등록기': 'Send a file for support · Temporary chat upload',
    '필요할 때만 사용': 'Use only when needed',
    '오류가 난 파일을 등록한 뒤 채팅에 알려주세요. 변환용 파일 등록과 별개이며, 한 번에 1개씩 전달할 수 있습니다.': 'Upload the problem file, then let us know in chat. This is separate from conversion uploads. One file at a time.',
    '확인이 끝날 때까지 새로고침하지 마세요. 새로고침하면 임시 복사본이 삭제됩니다.': 'Do not refresh until the review is complete. Refreshing deletes the temporary copy.',
    '임시 파일 등록': 'Upload support file',
    '임시 파일 추가': 'Add support files',
    '임시 파일 전체 삭제': 'Delete all support files',
    '삭제': 'Delete',
    '통합 송장과 주문 파일 등 여러 파일을 함께 등록한 뒤 채팅에 알려주세요. 이어서 추가해도 먼저 등록한 파일은 유지됩니다. 변환용 파일 등록과는 별개입니다.': 'Upload multiple tracking and order files for review, then let us know in chat. Adding files keeps earlier uploads. Conversion uploads are separate.',
    '최대 20개 · 파일당 30MB · 합계 200MB': 'Up to 20 files · 30 MB per file · 200 MB total',
    '확인이 끝날 때까지 새로고침하지 마세요. 새로고침하면 임시 복사본이 모두 삭제됩니다.': 'Do not refresh until the review is complete. Refreshing deletes all temporary copies.',
    '등록된 임시 파일이 없습니다. 여러 파일을 한꺼번에 선택하거나 이어서 추가할 수 있습니다.': 'No support files uploaded. Select multiple files together or add more later.',
    '송장 없는 주문을 결과 파일에서 제외': 'Exclude orders without matching tracking records from the output',
    '대상 이름과 건수 확인': 'Review affected names and counts',
    '송장 없는 주문': 'Orders without tracking',
    '연결할 수 있는 송장이 없습니다. 통합 송장 파일을 확인해 주세요.': 'No matching tracking records are available. Check the combined tracking file.',
    '임시 파일 삭제': 'Delete support file',
    '임시 등록기를 준비하고 있습니다…': 'Preparing the support uploader…',
    '임시 파일을 등록하고 있습니다…': 'Uploading support file…',
    '임시 파일을 삭제했습니다.': 'Support file deleted.',
    '등록된 임시 파일이 없습니다. 엑셀 파일을 선택해 주세요. (.xlsx · .xls · .csv / 최대 30MB)': 'No support file uploaded. Choose an Excel or CSV file, up to 30 MB.',
    '내 컴퓨터에서 안전하게 · 원본 파일 유지': 'Processed locally · Original files preserved',
    '파일 등록을 해제했습니다.': 'File removed.',
    '파일을 등록하고 있습니다…': 'Uploading the file…',
    '한 칸에는 파일 1개만 등록해 주세요.': 'Upload one file per upload area.',
    '엑셀(.xlsx, .xls) 또는 CSV(.csv) 파일을 선택해 주세요.': 'Choose an Excel (.xlsx, .xls) or CSV (.csv) file.',
    '내용이 있는 30MB 이하 파일을 선택해 주세요.': 'Choose a non-empty file up to 30 MB.',
    '30MB 이하 파일을 등록해 주세요.': 'Choose a file up to 30 MB.',
    '파일을 열 수 없습니다. 올바른 .xlsx 파일인지 확인해 주세요.': 'Cannot open the file. Check that it is a valid .xlsx workbook.',
    'CSV 따옴표 형식이 올바르지 않습니다.': 'Invalid CSV quotation marks. Export the CSV again.',
    '엑셀 내부 형식을 읽을 수 없습니다.': 'Cannot read the Excel file structure. Check the workbook format.',
    '주문 데이터가 있는 시트가 없습니다.': 'No worksheet containing order data was found.',
    '안내 시트를 제외한 주문 데이터 시트가 없습니다.': 'No order data worksheet was found outside the instruction sheet.',
    '.xlsx 또는 .csv 파일을 사용해 주세요. 네이버 암호 파일은 자동으로 해제합니다.': 'Use an .xlsx or .csv file. Naver files are unlocked automatically.',
    '이 파일은 암호가 설정되어 있습니다. 네이버 파일 등록란을 확인해 주세요.': 'This file is password protected. Use the Naver upload area for Naver files.',
    '네이버 파일을 기본 비밀번호 0000으로 열지 못했습니다. 비밀번호와 .xlsx 형식을 확인해 주세요.': 'Could not unlock the Naver file with password 0000. Check the password and .xlsx format.',
    '통합 송장 파일에 에이블리 송장이 없습니다.': 'No Ably tracking records were found in the combined tracking file.',
    '상품주문번호와 수취인명 열을 찾을 수 없습니다.': 'Missing required columns: product order ID and recipient name.',
    '운송장번호, 쇼핑몰, 수하인명 세 열을 찾지 못했습니다. 파일은 등록되었으니 양식을 확인해 주세요.': 'Missing required columns: tracking number, marketplace, and recipient name. Check the uploaded file.',
    '번호·묶음배송번호·주문번호·옵션ID·수취인이름 열이 있는 쿠팡 주문 파일을 등록해 주세요.': 'Upload a Coupang file with No., shipment group ID, order ID, option ID, and recipient name columns.',
    '수취인명과 송장번호 열이 있는 에이블리 파일을 등록해 주세요.': 'Upload an Ably file with recipient name and tracking number columns.',
    '받는사람': 'Recipient', '전화번호': 'Phone', '전화번호2': 'Phone 2', '주소': 'Address',
    '상품명': 'Product', '옵션': 'Option', '내품수량': 'Quantity', '배송메세지': 'Delivery instructions',
    '쇼핑몰': 'Marketplace', '상품주문번호': 'Product order ID', '수취인명': 'Recipient name',
    '수취인이름': 'Recipient name', '수하인명': 'Recipient name', '운송장번호': 'Tracking number',
    '송장번호': 'Tracking number', '배송방법': 'Shipping method', '택배사': 'Courier',
    '분리배송': 'Split shipment', '분리배송 Y/N': 'Split shipment Y/N', '번호': 'No.',
    '묶음배송번호': 'Shipment group ID', '주문번호': 'Order ID', '옵션ID': 'Option ID',
    '롯데택배': 'Lotte Global Logistics', '택배,등기,소포': 'Courier / registered mail / parcel',
    '시트': 'Worksheet', '제목 행': 'Header row', '양식 미리보기': 'Preview template',
    '쇼핑몰 ↑ → 수하인명 ↑': 'Marketplace ↑ → Recipient name ↑',
    '등록된 데이터가 없습니다.': 'No data uploaded.'
  }));
  const marketNames = { 네이버: 'Naver', 쿠팡: 'Coupang', 에이블리: 'Ably' };
  const rules = [
    [/^송장 없는 주문 (\d+)건$/, m => `${m[1]} orders without matching tracking records`],
    [/^등록한 주문 (\d+)건 중 (\d+)건을 연결할 수 있습니다\.$/, m => `${m[2]} of ${m[1]} uploaded orders can be matched.`],
    [/^(\d+)건 제외 선택됨 · 출력 (\d+)건$/, m => `${m[1]} orders excluded · ${m[2]} output records`],
    [/^송장이 없는 주문 (\d+)건을 확인해 주세요\./, m => `Review ${m[1]} orders without tracking. Update your files or choose to exclude these orders below.`],
    [/^임시 파일 등록 중 (\d+) \/ (\d+)$/, m => `Uploading support file ${m[1]} of ${m[2]}`],
    [/^(\d+)개 추가 완료 · 총 (\d+)개 등록\. (.*)$/, m => `${m[1]} files added · ${m[2]} files uploaded. ` + (m[3].startsWith('등록 실패') ? 'Some files could not be added. See the details above; successful uploads are kept.' : 'Let us know in chat. Do not refresh until review is complete.')],
    [/^임시 파일을 삭제했습니다\. 현재 (\d+)개 등록\.$/, m => `Support files deleted · ${m[1]} files remain.`],
    [/^(\d+)건$/, m => `${m[1]} records`],
    [/^(\d+)개 쇼핑몰$/, m => `${m[1]} marketplaces`],
    [/^(\d+)개 쇼핑몰의 안내를 확인해 주세요$/, m => `Check the guidance for ${m[1]} marketplaces`],
    [/^롯데 접수 파일\s*\d+건$/, () => 'Lotte shipping file'],
    [/^(통합 송장|정렬된 송장) 미리보기\s*\d+건$/, () => 'Preview sorted tracking data'],
    [/^통합 송장 미리보기\s*(확인 중|확인 필요)$/, () => 'Preview combined tracking file'],
    [/^등록한 주문 (\d+)건 보기$/, m => `Preview ${m[1]} uploaded orders`],
    [/^검증 통과 · (\d+)건 일치$/, m => `Verified · ${m[1]} matching records`],
    [/^2번 주문 (\d+)건 기준 · 남는 송장 (\d+)건 제외$/, m => `Based on ${m[1]} orders in step 2 · ${m[2]} surplus tracking rows excluded`],
    [/^(네이버|쿠팡|에이블리) 송장번호–수취인명 검증 실패: 2번 주문에 필요한 송장 건수가 부족합니다\. 수취인명: (.*)$/, m => `${marketNames[m[1]]}: not enough matching tracking rows for recipient "${m[2]}" in step 2. Check the name and tracking file.`],
    [/^\d+건 · 수취인(명|이름) 오름차순 정렬 완료$/, () => 'Sorted by recipient name in ascending order'],
    [/^(네이버|쿠팡|에이블리) · 열 연결 확인/, m => `${marketNames[m[1]]} · Review column mapping`],
    [/^\d+건 · 원본 순서·중복·빈 값 그대로 복사/, () => 'Original order, duplicates, and blank values preserved'],
    [/^지정 열을 찾을 수 없습니다: (.+)$/, m => 'Required columns are missing: ' + m[1].split(' / ').map(s => s.replace(/^(네이버|쿠팡|에이블리): /, (_, market) => marketNames[market] + ': ')).join(' / ')],
    [/^1번 택배 접수에 필요한 열을 확인해 주세요: /, () => 'Check missing or ambiguous shipping columns in the mapping above. Upload a full order file if shipping details are absent.'],
    [/^.+ · 새로고침하면 삭제됨$/, () => 'Cleared on refresh'],
    [/^브라우저에 파일을 등록했습니다\. 새로고침하면 삭제됩니다\. (.+)$/, m => 'Uploaded to this browser; cleared on refresh. ' + (m[1].includes('쇼핑몰 →') ? 'Sorted by marketplace and recipient name.' : m[1].includes('미리보기') ? 'You can now review the preview.' : translate(m[1]) || 'Check the file details below.')],
    [/^.+ 검증을 통과한 (네이버|쿠팡|에이블리) 파일 (\d+)건을 다운로드했습니다\.(?: 송장 없는 주문 (\d+)건을 제외했습니다\.)?$/, m => `Downloaded ${m[2]} verified ${marketNames[m[1]]} records.` + (m[3] ? ` Excluded ${m[3]} orders without tracking.` : '')],
    [/^(네이버|쿠팡|에이블리) 건수가 다릅니다\. 주문 (\d+)건 \/ 송장 (\d+)건 \/ 결과 (\d+)건$/, m => `${marketNames[m[1]]} record counts do not match. Orders: ${m[2]}; tracking: ${m[3]}; output: ${m[4]}.`],
    [/검증 실패: 결과 (\d+)행이 원본과 일치하지 않습니다\.$/, m => `Validation failed: output row ${m[1]} does not match the original data. Check recipient names, order details, and tracking numbers.`],
    [/검증 실패: 원본의 일부 행이 누락되었습니다\.$/, () => 'Validation failed: some original rows are missing. Check the uploaded files.'],
    [/^상품주문번호–수취인명: (\d+)건 일치송장번호–수취인명: (\d+)건 일치/, m => `Product order ID / recipient: ${m[1]} matches. Tracking number / recipient: ${m[2]} matches. Row count, sorting, shipping method, and courier also match.`],
    [/^주문 정보–수취인이름: (\d+)건 일치송장번호–수취인이름: (\d+)건 일치$/, m => `Order details / recipient: ${m[1]} matches. Tracking number / recipient: ${m[2]} matches.`],
    [/^송장번호 외 모든 주문 정보 유지송장번호–수취인명: (\d+)건 일치/, m => `All order data except tracking numbers is preserved. Tracking number / recipient: ${m[1]} matches. The generated workbook is checked again.`],
    [/ · 등록 완료\. 이제 채팅에 알려주세요\./, () => 'Uploaded. Let us know in chat. Do not refresh until the review is complete.'],
    [/^임시 등록기를 시작하지 못했습니다\./, () => 'Could not start the support uploader. Restart the Shipping Workspace server.'],
    [/^내용이 있는 30MB 이하 엑셀/, () => 'Choose a non-empty Excel or CSV file up to 30 MB.'],
    [/^원본 시트와 서식을 유지하려면/, () => 'Use an Ably .xlsx workbook to preserve its sheets and formatting.'],
    [/^구형 .xls 파일을 등록했습니다\./, () => 'Legacy .xls files are not supported for preview. Save the file as .xlsx or .csv and upload it again.'],
    [/^검증 중 등록 파일이 변경되었습니다\./, () => 'The uploaded files changed during verification. Download again using the new files.'],
    [/^(.+) 이전에 등록한 파일은 그대로 유지됩니다\.$/, m => (translate(m[1]) || 'Could not read this file.') + ' The previously uploaded file is still available.'],
    [/열이 중복되어 있습니다|같은 제목의 열이 여러 개/, () => 'Duplicate column headers found. Keep one column for each required field.'],
    [/시트 또는 제목 행이 여러 개|시트를 하나로 확인할 수 없습니다/, () => 'More than one matching worksheet or header was found. Upload a file with one matching data table.'],
    [/주문 행이 없습니다/, () => 'No order records were found. Check the uploaded file.'],
    [/수취인(이름|명).*빈|수취인명이 비어/, () => 'An order record has a blank recipient name or required order ID. Check the source file.'],
    [/송장번호 또는 수하인명이 비어/, () => 'A tracking number or recipient name is blank. Check the combined tracking file.'],
    [/주문 정보와 송장 데이터가 모두 필요합니다/, () => 'Both order information and matching tracking data are required.'],
    [/^에이블리 발송 관리 시트에 수식·병합/, () => 'This Ably worksheet contains formulas, merged cells, links, or other features that need special handling when sorting. Check the workbook.'],
    [/검증.*실패/, () => 'Output verification failed. Check that the original order details, recipients, and tracking numbers match.']
  ];
  function translate(text) {
    if (captions.has(text)) return captions.get(text);
    for (const [pattern, format] of rules) {
      const match = text.match(pattern);
      if (match) return format(match);
    }
    return '';
  }
  // Explicit UI regions: filenames, customer cells, and select options are excluded.
  const selector = [
    '.skip-link', '.brand small', '.workspace', '.nav > span:last-child', '.sidefoot',
    '#workspace-title', '.help-link', '.session-note p', '.intro h1', '.intro p', '.eyebrow',
    '.workflow-summary > div > span', '.workflow-summary strong', '.step h2', '.step > span',
    '.state-pill', '.drop', '.naver-password-notice', '.filename:not(:has(.remove))',
    '#message', '#summary', '.mapping-status', '.maphint', 'label.field',
    'button:not(.remove)', 'summary:not(#temporary-help > summary)',
    '.resulttop h2', '.result-caption', 'td.empty', 'table th',
    '.notes b', '.notes p', '.source-copy h3', '.source-copy p', '#tracking-file-limit',
    '#tracking-file-meta', '#tracking-message', '.sort-label', '.output-kind',
    '.template-drop p', '.template-drop > small', '.template-file > small', '.output-waiting', '.tracking-scope-note',
    '.naver-fixed-values > strong', '.naver-fixed-values p', '.naver-fixed-values dt', '.naver-fixed-values dd',
    '.tracking-parse-error', '.download-help', '#tracking-storage-note',
    '.tracking-exceptions > strong', '.tracking-exceptions > p', '.tracking-exceptions label > span',
    '#temporary-help > summary > span', '.temporary-content p', 'footer > span:last-child'
  ].join(',');
  function sourceText(element) {
    const copy = element.cloneNode(true);
    copy.querySelectorAll('.en-caption, select, input').forEach(node => node.remove());
    return copy.textContent.replace(/\s+/g, ' ').trim();
  }
  function decorate() {
    observer.disconnect();
    document.querySelectorAll(selector).forEach(element => {
      const source = sourceText(element);
      let english = translate(source);
      if (element.matches('.nav > span:last-child')) english = element.closest('[data-workspace]').dataset.workspace === 'orders' ? 'Upload files for shipping labels' : 'Convert tracking number files';
      if (element.matches('.sidefoot')) english = 'Processed locally · Cleared on refresh';
      if (element.matches('.drop')) english = 'Choose a file or drag it here';
      if (element.id === 'drop0' || element.id === 'drop1') english = 'Choose or drop an order or shipment file (.xlsx / .csv)';
      if (element.id === 'drop2') english = 'Choose or drop an Ably order or shipment management file';
      let caption = element.querySelector(':scope > .en-caption');
      if (!english) { caption?.remove(); return; }
      if (!caption) {
        caption = document.createElement('small');
        caption.className = 'en-caption';
        caption.lang = 'en';
        const select = element.matches('label.field') && element.querySelector('select');
        if (select) element.insertBefore(caption, select);
        else element.append(caption);
      }
      if (caption.textContent !== english) caption.textContent = english;
    });
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  }
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; decorate(); });
  });
  decorate();
})();
