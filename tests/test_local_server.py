import http.client
import importlib.util
import json
from pathlib import Path
import tempfile
import threading
import unittest
from urllib.parse import quote

spec = importlib.util.spec_from_file_location('local_server', Path(__file__).resolve().parents[1] / 'local_server.py')
server_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server_module)


class UploadTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.server = server_module.WorkspaceServer(('127.0.0.1', 0), self.temp.name)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f'http://127.0.0.1:{self.server.server_port}'
        self.session = json.loads(self.request('POST', '/api/session')[1])['session']

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def request(self, method, path, data=None, **overrides):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port)
        headers = {'Origin': self.origin, 'X-File-Name': quote('테스트 송장.csv')}
        headers['X-Workspace-Session'] = getattr(self, 'session', '')
        headers.update(overrides)
        connection.request(method, path, data, headers)
        response = connection.getresponse()
        status, body = response.status, response.read()
        connection.close()
        return status, body

    def test_upload_read_and_remove(self):
        body = '운송장번호,쇼핑몰,수하인명\n0001,네이버,김테스트'.encode()
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', body)[0], 200)
        meta = json.loads(self.request('GET', '/api/tracking-files')[1])['temporary']
        self.assertEqual(meta['name'], '테스트 송장.csv')
        self.assertEqual(self.request('GET', '/api/tracking-files/temporary')[1], body)
        self.assertEqual(self.request('DELETE', '/api/tracking-files/temporary')[0], 200)
        self.assertEqual(self.request('GET', '/api/tracking-files/temporary')[0], 404)
        self.assertEqual(list(Path(self.temp.name).rglob('*')), [])

    def test_refresh_clears_copies_and_rejects_late_upload(self):
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', b'old')[0], 200)
        legacy = Path(self.temp.name) / 'removed'
        legacy.mkdir()
        (legacy / 'source-old.xlsx').write_bytes(b'legacy')
        result = json.loads(self.request('POST', '/api/session')[1])
        self.assertEqual(list(Path(self.temp.name).rglob('*')), [])
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', b'late')[0], 409)
        self.session = result['session']
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', b'new')[0], 200)
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', b'replaced')[0], 200)
        self.assertEqual(len(list(Path(self.temp.name).iterdir())), 2)
        self.assertEqual(self.request('GET', '/api/tracking-files/temporary')[1], b'replaced')

    def test_reject_cross_origin_and_arbitrary_paths(self):
        self.assertEqual(self.request('POST', '/api/tracking-files/source', b'x', Origin='https://example.com')[0], 403)
        self.assertEqual(self.request('GET', '/api/status', Host='example.com')[0], 403)
        self.assertEqual(self.request('POST', '/api/tracking-files/other', b'x')[0], 404)
        self.assertEqual(self.request('POST', '/api/tracking-files/temporary', b'x', **{'X-File-Name': 'script.js'})[0], 400)
        self.assertEqual(self.request('GET', '/.git/config')[0], 404)
        self.assertEqual(self.request('GET', '/uploads/tracking/source.json')[0], 404)


if __name__ == '__main__':
    unittest.main()
