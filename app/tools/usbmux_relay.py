# Bridges one usbmuxd connection between WSL and Windows.
# WSL's socat runs this through interop for every connection: our stdin/stdout become a
# socket to the Apple Devices service on 127.0.0.1:27015, which talks to the iPhone over USB.
# Used because WSL's mirrored networking fails on this laptop (0x8007054f) and the
# documented portproxy route needs admin rights.
import msvcrt
import os
import socket
import threading

msvcrt.setmode(0, os.O_BINARY)
msvcrt.setmode(1, os.O_BINARY)
sock = socket.create_connection(("127.0.0.1", 27015))
sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)


def upstream():
    try:
        while True:
            data = os.read(0, 65536)
            if not data:
                break
            sock.sendall(data)
    except OSError:
        pass
    finally:
        try:
            sock.shutdown(socket.SHUT_WR)
        except OSError:
            pass


threading.Thread(target=upstream, daemon=True).start()
try:
    while True:
        data = sock.recv(65536)
        if not data:
            break
        view = memoryview(data)
        while view:
            view = view[os.write(1, view):]
except OSError:
    pass
