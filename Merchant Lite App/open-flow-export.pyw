"""Opens the Flow Export page. The desktop shortcut "M-PESA Flow Export" runs this.
The page cannot read the screens from a plain file, so this serves the project
folder on this computer only, then opens the page in the default browser."""
import functools, http.server, os, urllib.request, webbrowser

PORT = 5510
URL = 'http://127.0.0.1:%d/Merchant%%20Lite%%20App/flow-export.html' % PORT
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')  # always the latest screens
        super().end_headers()

    def log_message(self, *args):  # no window, so nowhere to log
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256  # a screen asks for many files at once; the default of 5 drops some


def running():
    try:
        with urllib.request.urlopen(URL, timeout=2) as r:
            return r.status == 200
    except OSError:
        return False


if running():
    webbrowser.open(URL)
else:
    server = Server(('127.0.0.1', PORT), functools.partial(Handler, directory=ROOT))
    webbrowser.open(URL)
    server.serve_forever()
