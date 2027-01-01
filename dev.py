#!/usr/bin/env python3
"""Local test server: python3 dev.py [port] [folder], then open http://localhost:8200/

Unlike `python3 -m http.server`, it always serves the latest files (no browser caching) and
supports range requests, which browsers need to jump to a point in a song.
"""
import functools
import io
import os
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    def send_head(self):
        wanted = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
        path = self.translate_path(self.path)
        if not wanted or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        start = int(wanted[1])
        end = min(int(wanted[2] or size - 1), size - 1)
        if start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{size}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        with open(path, 'rb') as f:
            f.seek(start)
            part = f.read(end - start + 1)
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.send_header('Content-Length', str(len(part)))
        self.end_headers()
        return io.BytesIO(part)


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8200
folder = sys.argv[2] if len(sys.argv) > 2 else '.'
ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=folder)).serve_forever()
