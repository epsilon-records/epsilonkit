"""Build a private, unapproved candidate for the first-party macOS download."""

import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile


def run(*args):
    subprocess.run(args, check=True)


def output(*args):
    return subprocess.check_output(args, text=True)


def metadata(package, version):
    digest = hashlib.sha256()
    with package.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    if not package.stat().st_size:
        raise ValueError("Empty installer")
    return dict(version=version, filename=package.name, size=package.stat().st_size,
                sha256=digest.hexdigest(), universal=True, signed=True,
                notarized=True, stapled=True, approved=False)


def build(work, version, application, installer, profile):
    run("bash", "mac/build.sh", "--public", work, version)
    app = work / "EpsilonKit.app"
    sign = ("codesign", "--force", "--timestamp", "--options", "runtime",
            "--sign", application)
    for name in ("epsilonkit-service", "epsilonkit-tui", "EpsilonKit"):
        binary = app / "Contents/MacOS" / name
        run("lipo", "-verify_arch", "arm64", "x86_64", binary)
        run(*sign, binary)
    run(*sign, app)
    run("codesign", "--verify", "--deep", "--strict", "--all-architectures", app)

    root = work / "root"
    root.mkdir()
    app.rename(root / app.name)
    components = work / "components.plist"
    run("pkgbuild", "--analyze", "--root", root, components)
    bundles = plistlib.loads(components.read_bytes())
    if len(bundles) != 1 or bundles[0]["RootRelativeBundlePath"] != app.name:
        raise ValueError("Unexpected installer contents")
    bundles[0]["BundleIsRelocatable"] = False
    components.write_bytes(plistlib.dumps(bundles))

    stage = work / "candidate"
    stage.mkdir(mode=0o700)
    package = stage / f"EpsilonKit-{version}-universal.pkg"
    run("pkgbuild", "--root", root, "--component-plist", components,
        "--install-location", "/Applications", "--identifier", "co.epsilonkit.native.pkg",
        "--version", version, "--sign", installer, "--timestamp", package)
    if not package.is_file() or not package.stat().st_size:
        raise ValueError("Missing or empty installer")
    result = json.loads(output("xcrun", "notarytool", "submit", package,
                               "--keychain-profile", profile, "--wait", "--output-format", "json"))
    if result["status"] != "Accepted":
        raise ValueError(f"Notarization failed: {result}")
    run("xcrun", "stapler", "staple", package)
    run("xcrun", "stapler", "validate", package)
    signature = output("pkgutil", "--check-signature", package)
    if not any(line.strip() == f"1. {installer}" for line in signature.splitlines()):
        raise ValueError("Unexpected installer signer")
    run("spctl", "--assess", "--type", "install", "--verbose", package)
    manifest = metadata(package, version)
    (stage / "release.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return stage


def main(version):
    if not re.fullmatch(r"[1-9][0-9]{0,3}(?:\.(?:0|[1-9][0-9]?)){2}", version):
        sys.exit("Expected a release version such as 1.2.3")
    application = os.environ.get("EPSILONKIT_APPLICATION_IDENTITY", "")
    team = re.fullmatch(r"Developer ID Application: (.+ \([A-Z0-9]{10}\))", application)
    profile = os.environ.get("EPSILONKIT_NOTARY_PROFILE")
    if not team or not profile:
        sys.exit("Set a Developer ID Application identity and notary keychain profile")
    if sys.platform != "darwin":
        sys.exit("Packaging requires macOS")
    os.chdir(Path(__file__).resolve().parents[1])
    os.umask(0o022)
    destination = Path("dist/candidates") / version
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        sys.exit(f"Candidate already exists at {destination}")
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        stage = build(Path(tmp).resolve(), version, application,
                      "Developer ID Installer: " + team[1], profile)
        stage.rename(destination)
    print(destination.resolve())


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 mac/package_public.py VERSION")
    main(sys.argv[1])
