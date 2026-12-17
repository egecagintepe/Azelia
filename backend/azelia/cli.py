"""CLI entrypoint for Azelia (`azelia run`, `azelia replay`, `azelia simulate`, `azelia ports`)."""

from __future__ import annotations

import argparse
import threading
import time
import webbrowser
from pathlib import Path

import uvicorn

from azelia.api import AzeliaRuntime, create_app
from azelia.sources import ReplaySource, SerialSource, SimulatorSource, list_serial_ports


def _launch_server_with_ui(
    runtime: AzeliaRuntime,
    host: str,
    http_port: int,
    desktop: bool,
    open_browser: bool,
) -> None:
    app = create_app(runtime=runtime)
    url = f"http://{host}:{http_port}"

    if desktop:
        try:
            import webview
        except ImportError:
            desktop = False
        else:
            server = uvicorn.Server(
                uvicorn.Config(app, host=host, port=http_port, log_level="warning")
            )
            t = threading.Thread(target=server.run, daemon=True)
            t.start()
            time.sleep(0.6)
            webview.create_window("Azelia — Mission Control", url, width=1440, height=900)
            webview.start()
            server.should_exit = True
            return

    if open_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()

    uvicorn.run(app, host=host, port=http_port, log_level="info")


def _cmd_ports() -> int:
    ports = list_serial_ports()
    if not ports:
        print("No serial ports found.")
        return 0
    for p in ports:
        tag = " [CH340 AUTO-DETECT]" if p.is_ch340 else ""
        vid_pid = (
            f"{p.vid:04X}:{p.pid:04X}" if p.vid is not None and p.pid is not None else "----:----"
        )
        print(f"{p.device:<8} {vid_pid}  {p.description}{tag}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="azelia", description="Azelia — Personal Sky Observatory")
    sub = parser.add_subparsers(dest="command", required=True)

    # azelia ports
    sub.add_parser("ports", help="List available serial ports and highlight CH340")

    # azelia run
    p_run = sub.add_parser("run", help="Run Mission Control with live GPS serial hardware")
    p_run.add_argument("--port", default=None, help="Manual COM port (default: auto-detect CH340)")
    p_run.add_argument("--host", default="127.0.0.1")
    p_run.add_argument("--http-port", type=int, default=8765)
    p_run.add_argument("--desktop", action="store_true", help="Open native window via pywebview")
    p_run.add_argument("--no-browser", action="store_true", help="Do not auto-open browser")

    # azelia replay <file>
    p_rep = sub.add_parser("replay", help="Replay a recorded .nmea file")
    p_rep.add_argument("file", help="Path to .nmea recording")
    p_rep.add_argument("--speed", type=float, default=1.0, help="Playback speed (1, 5, 20)")
    p_rep.add_argument("--loop", action="store_true", help="Loop replay continuously")
    p_rep.add_argument("--host", default="127.0.0.1")
    p_rep.add_argument("--http-port", type=int, default=8765)
    p_rep.add_argument("--desktop", action="store_true")
    p_rep.add_argument("--no-browser", action="store_true")

    # azelia simulate
    p_sim = sub.add_parser("simulate", help="Run with simulated NMEA (badged SIMULATED)")
    p_sim.add_argument("--host", default="127.0.0.1")
    p_sim.add_argument("--http-port", type=int, default=8765)
    p_sim.add_argument("--desktop", action="store_true")
    p_sim.add_argument("--no-browser", action="store_true")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "ports":
        return _cmd_ports()

    if args.command == "run":
        runtime = AzeliaRuntime(initial_source=SerialSource(port=args.port))
    elif args.command == "replay":
        path = Path(args.file)
        if not path.exists():
            print(f"Error: replay file not found: {path}")
            return 2
        runtime = AzeliaRuntime(
            initial_source=ReplaySource(file_path=path, speed=args.speed, loop=args.loop)
        )
    elif args.command == "simulate":
        runtime = AzeliaRuntime(initial_source=SimulatorSource())
    else:
        parser.print_help()
        return 1

    _launch_server_with_ui(
        runtime=runtime,
        host=args.host,
        http_port=args.http_port,
        desktop=bool(args.desktop),
        open_browser=not bool(args.no_browser),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
