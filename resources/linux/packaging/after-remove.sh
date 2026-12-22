#!/bin/bash
# Remove only our install-owned symlink; preserve any unrelated /usr/bin/epsilonkit.
set -e

# RPM passes an instance count; dpkg passes the package lifecycle action.
case "${1-}" in
  0 | remove | purge) ;;
  *) exit 0 ;;
esac

link="/usr/bin/epsilonkit"

if [ -L "$link" ]; then
  target="$(readlink "$link" || true)"
  case "$target" in
    /opt/EpsilonKit/resources/bin/epsilonkit|/opt/epsilonkit-ide/resources/bin/epsilonkit|/opt/epsilonkit/resources/bin/epsilonkit)
      rm -f "$link"
      ;;
  esac
fi

exit 0
