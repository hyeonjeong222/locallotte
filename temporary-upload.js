// Temporary review uploads stay together until removed or the page is refreshed.
(() => {
  const choose = document.getElementById('temporary-choose');
  const input = document.getElementById('temporary-input');
  const remove = document.getElementById('temporary-remove');
  const status = document.getElementById('temporary-status');
  const list = document.getElementById('temporary-list');
  let session = null;
  let busy = false;
  let records = [];

  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, headers: {
      ...options.headers, 'X-Workspace-Session': session || ''
    } });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '등록에 실패했습니다. 다시 시도해 주세요.');
    return result;
  }

  function render() {
    choose.disabled = busy || !session;
    remove.disabled = busy || !session;
    remove.hidden = !records.length;
    choose.textContent = records.length ? '임시 파일 추가' : '임시 파일 등록';
    list.replaceChildren();
    records.forEach(record => {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = record.name + ' · ' + Math.max(1, Math.ceil(record.size / 1024)) + ' KB';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'textbtn';
      button.textContent = '삭제';
      button.setAttribute('aria-label', record.name + ' 삭제');
      button.disabled = busy || !session;
      button.onclick = () => removeFiles(record.id);
      item.append(label, button);
      list.append(item);
    });
  }

  choose.onclick = () => input.click();
  input.onchange = async () => {
    const files = [...input.files];
    input.value = '';
    if (!files.length || busy || !session) return;
    busy = true;
    render();
    let added = 0;
    const failures = [];
    try {
      for (const [index, file] of files.entries()) {
        status.textContent = '임시 파일 등록 중 ' + (index + 1) + ' / ' + files.length;
        try {
          if (!/\.(xlsx|xls|csv)$/i.test(file.name) || !file.size || file.size > 30 * 1024 * 1024) {
            throw Error('내용이 있는 30MB 이하 엑셀 또는 CSV 파일을 선택해 주세요.');
          }
          const result = await request('/api/tracking-files/temporary', {
            method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }, body: file
          });
          records.push(result);
          added++;
        } catch (error) { failures.push(file.name + ': ' + error.message); }
      }
      status.textContent = added + '개 추가 완료 · 총 ' + records.length + '개 등록. ' +
        (failures.length ? '등록 실패 ' + failures.length + '개: ' + failures.join(' / ') : '채팅에 알려주세요. 확인이 끝날 때까지 새로고침하지 마세요.');
    } finally { busy = false; render(); }
  };

  async function removeFiles(id) {
    if (busy || !session) return;
    busy = true;
    render();
    try {
      await request('/api/tracking-files/temporary' + (id ? '/' + id : ''), { method: 'DELETE' });
      records = id ? records.filter(record => record.id !== id) : [];
      status.textContent = '임시 파일을 삭제했습니다. 현재 ' + records.length + '개 등록.';
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; render(); }
  }
  remove.onclick = () => removeFiles();

  async function initialize() {
    try {
      if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') {
        throw Error('임시 등록기는 냠 폴더의 송장 작업실 바로가기로 열어 주세요.');
      }
      const server = await request('/api/status');
      if (server.version < 3) throw Error('여러 파일 등록을 사용하려면 송장 작업실 서버를 다시 실행해 주세요.');
      const result = await request('/api/session', { method: 'POST' });
      session = result.session;
      status.textContent = '등록된 임시 파일이 없습니다. 여러 파일을 한꺼번에 선택하거나 이어서 추가할 수 있습니다.';
    } catch (error) {
      status.textContent = '임시 등록기를 시작하지 못했습니다. ' + error.message;
    } finally { render(); }
  }
  initialize();
})();
