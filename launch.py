"""Start locally, opening only a verified SciNovelle endpoint."""
import json
import os
import socket
import threading
import time
import webbrowser
from urllib.request import urlopen
import uvicorn
from server import app


def ready(url):
    try:
        with urlopen(url+"api/status",timeout=1) as r:
            info=json.load(r)
            return info.get("version")==9 and info.get("product")=="SciNovelle"
    except (OSError, ValueError, AttributeError):
        return False


def main():
    port = int(os.getenv("PORT", "52188"))
    for i in range(port,port+30):
        url=f"http://127.0.0.1:{i}/"
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1",i))
            except OSError:
                if ready(url):
                    webbrowser.open(url)
                    return
                continue
        break
    else:
        raise RuntimeError("No free port. Please set PORT.")

    def open_when_ready():
        for _ in range(40):
            if ready(url):
                webbrowser.open(url)
                return
            time.sleep(.2)
    threading.Thread(target=open_when_ready,daemon=True).start()
    uvicorn.run(app,host="127.0.0.1",port=i)


if __name__=="__main__":
    main()
