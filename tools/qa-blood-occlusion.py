"""Run the synthetic CPU visibility workload without a renderer."""
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood


def main():
    with tempfile.TemporaryDirectory(prefix="roina-occlusion-") as directory:
        folder = Path(directory)
        for source in (blood.SRC / "modules/occlusion").glob("*.blood"):
            shutil.copyfile(source, folder / source.name)
        shutil.copyfile(Path(__file__).with_suffix(".blood"), folder / "workload.blood")
        (folder / "package.blood").write_text(
            f'Package {{ name: "workload", version: "0.1.0", toolchain: "{blood.VERSION}" }}\n',
            encoding="utf-8")
        subprocess.run(["blood", "check"], cwd=folder, check=True)
        subprocess.run(["blood", "lint"], cwd=folder, check=True)
        subprocess.run(["blood", "test", "--engine", "native", "--release", "--show-output",
                        "-k", "adaptive workload"], cwd=folder, check=True)


if __name__ == "__main__":
    main()
