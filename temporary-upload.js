// Temporary review uploader. Remove with its HTML section after setup.
(() => {
  const choose = document.getElementById('temporary-choose');
  const input = document.getElementById('temporary-input');
  const remove = document.getElementById('temporary-remove');
  const status = document.getElementById('temporary-status');
  let session = null;
  let busy = false;

  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, headers: {
      ...options.headers, 'X-Workspace-Session': session || ''
    } });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '등록에 실패했습니다. 다시 시도해 주세요.');
    return result;
  }

  function setBusy(value) {
    busy = value;
    choose.disabled = value || !session;
    remove.disabled = value || !session;
  }

  choose.onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file || busy || !session) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name) || !file.size || file.size > 30 * 1024 * 1024) {
      status.textContent = '내용이 있는 30MB 이하 엑셀(.xlsx, .xls) 또는 CSV 파일을 선택해 주세요.';
      return;
    }
    setBusy(true);
    status.textContent = '임시 파일을 등록하고 있습니다…';
    try {
      const result = await request('/api/tracking-files/temporary', {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }, body: file
      });
      status.textContent = result.name + ' · 등록 완료. 이제 채팅에 알려주세요. 확인이 끝날 때까지 새로고침하지 마세요.';
      remove.hidden = false;
      choose.textContent = '임시 파일 교체';
    } catch (error) { status.textContent = error.message; }
    finally { setBusy(false); }
  };

  remove.onclick = async () => {
    if (busy || !session) return;
    setBusy(true);
    try {
      await request('/api/tracking-files/temporary', { method: 'DELETE' });
      status.textContent = '임시 파일을 삭제했습니다.';
      remove.hidden = true;
      choose.textContent = '임시 파일 등록';
    } catch (error) { status.textContent = error.message; }
    finally { setBusy(false); }
  };

  async function initialize() {
    try {
      if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') {
        throw Error('임시 등록기는 냠 폴더의 송장 작업실 바로가기로 열어 주세요.');
      }
      const result = await request('/api/session', { method: 'POST' });
      session = result.session;
      status.textContent = '등록된 임시 파일이 없습니다. 엑셀 파일을 선택해 주세요. (.xlsx · .xls · .csv / 최대 30MB)';
    } catch (error) {
      status.textContent = '임시 등록기를 시작하지 못했습니다. 송장 작업실 서버를 다시 실행해 주세요. ' + error.message;
    } finally { setBusy(false); }
  }
  initialize();
})();
