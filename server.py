
import json
import socket
import io
import zipfile

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent

AUDIO_EXTENSIONS = {
    ".mp3", ".wav", ".ogg", ".m4a", ".aac"
}


class SoundboardHandler(SimpleHTTPRequestHandler):

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):

        if self.path == "/api/library":
            self.send_library()
            return

        if self.path == "/api/export":
            self.export_library()
            return

        super().do_GET()

    def send_library(self):

        library = {
            "music": {},
            "voices": {}
        }

        for faction in ["terran", "protoss", "zerg"]:

            music_folder = ROOT / "music" / faction

            library["music"][faction] = [
                f"/music/{faction}/{file.name}"
                for file in music_folder.iterdir()
                if file.is_file()
                and file.suffix.lower() in AUDIO_EXTENSIONS
            ] if music_folder.exists() else []

            voices_folder = ROOT / "voices" / faction

            library["voices"][faction] = {}

            if voices_folder.exists():

                for unit_folder in voices_folder.iterdir():

                    if unit_folder.is_dir():

                        library["voices"][faction][unit_folder.name] = [
                            f"/voices/{faction}/{unit_folder.name}/{file.name}"
                            for file in unit_folder.iterdir()
                            if file.is_file()
                            and file.suffix.lower() in AUDIO_EXTENSIONS
                        ]

        data = json.dumps(library).encode("utf-8")

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        self.wfile.write(data)

    def export_library(self):

        buffer = io.BytesIO()

        with zipfile.ZipFile(
            buffer, "w", zipfile.ZIP_DEFLATED
        ) as archive:

            for folder in ["music", "voices"]:

                source = ROOT / folder

                if not source.exists():
                    continue

                for file in source.rglob("*"):

                    if file.is_file() and file.suffix.lower() in AUDIO_EXTENSIONS:

                        archive.write(
                            file,
                            file.relative_to(ROOT)
                        )

        data = buffer.getvalue()

        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header(
            "Content-Disposition",
            'attachment; filename="StarCraftSoundboard.zip"'
        )
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()

        self.wfile.write(data)


def get_local_ip():

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


if __name__ == "__main__":

    server = ThreadingHTTPServer(
        ("0.0.0.0", 8000),
        SoundboardHandler
    )

    print("\nSTARCRAFT SOUNDBOARD EXPORTER")
    print("-----------------------------")
    print(f"PC: http://localhost:8000")
    print(f"Export: http://localhost:8000/api/export")
    print("\nPress CTRL+C to stop.")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
