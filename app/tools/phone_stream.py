"""Record the Agent Bots debug stream from the iPhone over the USB cable.

The app serves its rendered AR view (camera, agents, windows, with the hand tracking drawn on
top) as MJPEG on port 8099 of the phone. This asks Windows' Apple Devices service (usbmuxd on
127.0.0.1:27015) to connect to that port and saves every frame as a numbered JPEG. No Wi-Fi
and no WSL needed. It waits for the app to start and reconnects if the app restarts.

    python tools/phone_stream.py OUTDIR [--seconds 600] [--fps 5]

OUTDIR gets f_00001.jpg, f_00002.jpg, ..., latest.jpg (always the newest) and frames.txt
(frame number, wall clock time, seconds since start).
"""
import argparse
import os
import plistlib
import socket
import struct
import time

MUX = ("127.0.0.1", 27015)
PORT = 8099


def recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("usbmuxd closed the connection")
        buf += chunk
    return buf


def mux_request(sock, message, tag):
    payload = plistlib.dumps(message)
    sock.sendall(struct.pack("<IIII", 16 + len(payload), 1, 8, tag) + payload)
    length, _, _, _ = struct.unpack("<IIII", recv_exact(sock, 16))
    return plistlib.loads(recv_exact(sock, length - 16))


def usb_device():
    with socket.create_connection(MUX, timeout=5) as s:
        reply = mux_request(s, {"MessageType": "ListDevices", "ClientVersionString": "agentbots", "ProgName": "agentbots"}, 1)
    for d in reply.get("DeviceList", []):
        if d.get("Properties", {}).get("ConnectionType") == "USB":
            return d["DeviceID"]
    return None


def open_port(device_id, port):
    s = socket.create_connection(MUX, timeout=5)
    reply = mux_request(s, {"MessageType": "Connect", "DeviceID": device_id, "PortNumber": socket.htons(port),
                            "ClientVersionString": "agentbots", "ProgName": "agentbots"}, 2)
    if reply.get("Number") != 0:
        s.close()
        raise ConnectionRefusedError(f"the phone refused port {port} (is the app open?)")
    s.settimeout(10)
    return s


def record(out, seconds, fps):
    os.makedirs(out, exist_ok=True)
    index = open(os.path.join(out, "frames.txt"), "a", encoding="utf-8")
    start = time.time()
    n = len([f for f in os.listdir(out) if f.startswith("f_")])
    waiting_said = False
    while time.time() - start < seconds:
        try:
            device = usb_device()
            if device is None:
                raise ConnectionError("no iPhone on USB")
            sock = open_port(device, PORT)
        except (OSError, ConnectionError) as e:
            if not waiting_said:
                print(f"waiting for the app: {e}", flush=True)
                waiting_said = True
            time.sleep(2)
            continue
        print("connected, recording", flush=True)
        waiting_said = False
        sock.sendall(f"GET /stream?fps={fps} HTTP/1.1\r\nHost: phone\r\n\r\n".encode())
        f = sock.makefile("rb")
        try:
            while f.readline() not in (b"\r\n", b""):
                pass
            while time.time() - start < seconds:
                line = f.readline()
                if not line:
                    break
                if not line.startswith(b"--frame"):
                    continue
                length = 0
                while True:
                    h = f.readline()
                    if h in (b"\r\n", b""):
                        break
                    if h.lower().startswith(b"content-length:"):
                        length = int(h.split(b":", 1)[1])
                data = f.read(length)
                if len(data) < length:
                    break
                n += 1
                with open(os.path.join(out, f"f_{n:05d}.jpg"), "wb") as fh:
                    fh.write(data)
                tmp = os.path.join(out, "latest.tmp")
                with open(tmp, "wb") as fh:
                    fh.write(data)
                os.replace(tmp, os.path.join(out, "latest.jpg"))
                index.write(f"{n}\t{time.strftime('%H:%M:%S')}\t{time.time() - start:.2f}\n")
                index.flush()
                if n % 50 == 0:
                    print(f"{n} frames", flush=True)
        except (OSError, ConnectionError) as e:
            print(f"stream dropped: {e}", flush=True)
        finally:
            sock.close()
        time.sleep(1)
    print(f"done: {n} frames in {out}", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out")
    ap.add_argument("--seconds", type=float, default=600)
    ap.add_argument("--fps", type=float, default=5)
    a = ap.parse_args()
    record(a.out, a.seconds, a.fps)
