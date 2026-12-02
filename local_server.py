"""Serve the workspace with a temporary, refresh-cleared review upload."""

import argparse
import json
import mimetypes
import os
from pathlib import Path
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
import uuid
import webbrowser

ROOT = Path(__file__).resolve().parent
APP_ID = "locallotte-tracking-workspace"
SLOTS = {"temporary"}
MAX_BYTES = 30 * 1024 * 1024
MAX_FILES = 20
MAX_TOTAL_BYTES = 200 * 1024 * 1024
ASSETS = {"index.html", "style.css", "workspaces.css", "app.js", "workspaces.js",
          "tracking-data.js", "temporary-upload.js", "naver-template.xlsx", "naver-template-data.js", "coupang-template-data.js", "jszip.min.js", "xlsx-populate.min.js", "decrypt.js", "template-data.js"}


class WorkspaceServer(ThreadingHTTPServer):
    daemon_threads = True
    # Windows must not allow an older server to share the same listening port.
    allow_reuse_address = False

    def __init__(self, address, storage):
        self.storage = Path(storage)
        self.storage.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.session = None
        super().__init__(address, Handler)

    def clear_uploads(self):
        # Only remove uploaded copies inside the configured upload directory.
        root = self.storage.resolve()
        paths = sorted(root.rglob("*"), key=lambda p: len(p.parts), reverse=True)
        for path in paths:
            if path.is_symlink() or not path.resolve().is_relative_to(root):
                raise ValueError("Upload storage contains an unsafe path")
        for path in paths:
            if path.is_dir():
                path.rmdir()
            else:
                path.unlink()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send_bytes(self, status, body, content_type="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, status, value):
        self.send_bytes(status, json.dumps(value, ensure_ascii=False).encode("utf-8"))

    def local_request(self, mutation=False):
        host = f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host") != host:
            self.send_json(403, {"error": "이 컴퓨터의 로컬 주소로 접속해 주세요."})
            return False
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            self.send_json(403, {"error": "다른 웹사이트에서는 접근할 수 없습니다."})
            return False
        if mutation and self.headers.get("Origin") != f"http://{host}":
            self.send_json(403, {"error": "송장 작업실에서 파일을 등록해 주세요."})
            return False
        return True

    def temporary_files(self):
        path = self.server.storage / "temporary.json"
        if not path.exists():
            return []
        value = json.loads(path.read_text(encoding="utf-8"))
        # Read the previous single-file format without discarding its upload.
        records = value.get("files", []) if "files" in value else [value]
        for record in records:
            record.setdefault("id", Path(record["storedName"]).stem.removeprefix("temporary-"))
        return records

    def save_temporary_files(self, records):
        path = self.server.storage / "temporary.json"
        if not records:
            path.unlink(missing_ok=True)
            return
        temp = self.server.storage / "temporary.json.tmp"
        temp.write_text(json.dumps({"files": records}, ensure_ascii=False), encoding="utf-8")
        os.replace(temp, path)

    def temporary_path(self, stored_name):
        root = self.server.storage.resolve()
        path = root / stored_name
        if Path(stored_name).name != stored_name or path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError("Upload storage contains an unsafe path")
        return path

    def temporary_id(self, path):
        match = re.fullmatch(r"/api/tracking-files/temporary(?:/([0-9a-f]{32}))?", path)
        return (match.group(1) or "latest") if match else None

    def current_session(self):
        if not self.server.session or self.headers.get("X-Workspace-Session") != self.server.session:
            self.send_json(409, {"error": "새로고침으로 등록이 초기화되었습니다. 이 화면도 새로고침해 주세요."})
            return False
        return True

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.local_request():
            return
        path = urlsplit(self.path).path
        if path == "/api/status":
            return self.send_json(200, {"app": APP_ID, "workspace": str(ROOT), "version": 3})
        if path == "/api/tracking-files":
            with self.server.lock:
                records = self.temporary_files()
            return self.send_json(200, {"temporary": records[-1] if records else None, "temporaryFiles": records})
        if path.startswith("/api/tracking-files/"):
            file_id = self.temporary_id(path)
            if file_id is None:
                return self.send_json(404, {"error": "파일 구분을 찾을 수 없습니다."})
            with self.server.lock:
                records = self.temporary_files()
                meta = (records[-1] if records else None) if file_id == "latest" else next((r for r in records if r["id"] == file_id), None)
                if not meta:
                    return self.send_json(404, {"error": "등록된 파일이 없습니다."})
                data = self.temporary_path(meta["storedName"]).read_bytes()
            return self.send_bytes(200, data, "application/octet-stream")
        name = "index.html" if path == "/" else path.lstrip("/")
        if name not in ASSETS:
            return self.send_json(404, {"error": "페이지를 찾을 수 없습니다."})
        mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
        self.send_bytes(200, (ROOT / name).read_bytes(), mime + "; charset=utf-8")

    def do_POST(self):
        if not self.local_request(mutation=True):
            return
        path = urlsplit(self.path).path
        if path == "/api/session":
            with self.server.lock:
                self.server.clear_uploads()
                self.server.session = uuid.uuid4().hex
                return self.send_json(200, {"session": self.server.session})
        slot = path.rsplit("/", 1)[-1]
        if path != f"/api/tracking-files/{slot}" or slot not in SLOTS:
            return self.send_json(404, {"error": "파일 구분을 찾을 수 없습니다."})
        name = unquote(self.headers.get("X-File-Name", "")).replace("\\", "/").rsplit("/", 1)[-1]
        extension = Path(name).suffix.lower()
        if not name or len(name) > 220 or extension not in {".xlsx", ".xls", ".csv"}:
            return self.send_json(400, {"error": "엑셀 또는 CSV 파일을 선택해 주세요."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if not 0 < size <= MAX_BYTES:
            self.close_connection = True
            return self.send_json(413, {"error": "내용이 있는 30MB 이하 파일을 선택해 주세요."})
        self.connection.settimeout(30)
        try:
            body = self.rfile.read(size)
        except (TimeoutError, OSError):
            return self.send_json(408, {"error": "파일 전송 시간이 초과되었습니다. 다시 등록해 주세요."})
        if len(body) != size:
            return self.send_json(400, {"error": "파일 전송이 완료되지 않았습니다."})
        # Write a new version first; the metadata is the atomic pointer to it.
        file_id = uuid.uuid4().hex
        stored_name = f"{slot}-{file_id}{extension}"
        record = {"id": file_id, "name": name, "size": size, "storedName": stored_name}
        with self.server.lock:
            # Check after reading the body so a late upload cannot survive refresh.
            if not self.current_session():
                return
            records = self.temporary_files()
            if len(records) >= MAX_FILES or sum(r["size"] for r in records) + size > MAX_TOTAL_BYTES:
                return self.send_json(413, {"error": "임시 파일은 최대 20개, 합계 200MB까지 등록할 수 있습니다. 필요 없는 파일을 삭제해 주세요."})
            stored_path = self.temporary_path(stored_name)
            stored_path.write_bytes(body)
            try:
                self.save_temporary_files([*records, record])
            except OSError:
                stored_path.unlink(missing_ok=True)
                raise
        self.send_json(200, record)

    def do_DELETE(self):
        if not self.local_request(mutation=True):
            return
        path = urlsplit(self.path).path
        file_id = self.temporary_id(path)
        if file_id is None:
            return self.send_json(404, {"error": "파일 구분을 찾을 수 없습니다."})
        with self.server.lock:
            if not self.current_session():
                return
            records = self.temporary_files()
            removed = records if file_id == "latest" else [r for r in records if r["id"] == file_id]
            if file_id != "latest" and not removed:
                return self.send_json(404, {"error": "등록된 파일이 없습니다."})
            retained = [r for r in records if r not in removed]
            paths = [self.temporary_path(r["storedName"]) for r in removed]
            self.save_temporary_files(retained)
            for stored_path in paths:
                stored_path.unlink(missing_ok=True)
        self.send_json(200, {"removed": True})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--storage", default=str(ROOT / "uploads" / "tracking"))
    args = parser.parse_args()
    address = f"http://127.0.0.1:{args.port}"
    try:
        server = WorkspaceServer(("127.0.0.1", args.port), args.storage)
    except OSError:
        with urlopen(address + "/api/status", timeout=3) as response:
            status = json.load(response)
        if status.get("app") != APP_ID or status.get("workspace") != str(ROOT):
            raise RuntimeError("로컬 실행 포트를 다른 프로그램이 사용 중입니다.")
        if args.open:
            webbrowser.open(address + "/#tracking")
        return
    if args.open:
        threading.Timer(0.3, lambda: webbrowser.open(address + "/#tracking")).start()
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
