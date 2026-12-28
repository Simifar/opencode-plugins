#!/usr/bin/env bash
# Installs OpenCode Go Usage and/or Spark Pet into OpenCode from GitHub releases.
# Usage: ./install.sh [--plugin both|go|spark] [--version x.y.z] [--dry-run]
set -euo pipefail

REPO="Simifar/opencode-plugins"
PLUGIN="both"
VERSION=""
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: install.sh [options]

Installs OpenCode Go Usage and/or Spark Pet into OpenCode from GitHub releases.

Options:
  --plugin both|go|spark   Which plugin to install (default: both)
  --version x.y.z          Install a specific version instead of the latest release
  --dry-run                Print the opencode commands without running them
  -h, --help               Show this help

Examples:
  ./install.sh
  ./install.sh --plugin spark
  ./install.sh --plugin go --version 1.0.0
  ./install.sh --dry-run
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --plugin)
      [ $# -ge 2 ] || { echo "Missing value for --plugin" >&2; exit 2; }
      PLUGIN="$2"
      shift 2
      ;;
    --plugin=*)
      PLUGIN="${1#*=}"
      shift
      ;;
    --version)
      [ $# -ge 2 ] || { echo "Missing value for --version" >&2; exit 2; }
      VERSION="$2"
      shift 2
      ;;
    --version=*)
      VERSION="${1#*=}"
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

case "$PLUGIN" in
  both) SELECTED="go spark" ;;
  go) SELECTED="go" ;;
  spark) SELECTED="spark" ;;
  *) echo "Invalid --plugin '$PLUGIN'. Use both, go or spark." >&2; exit 2 ;;
esac

if [ -n "$VERSION" ]; then
  CLEAN="${VERSION#v}"
  if ! printf '%s' "$CLEAN" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.-]+)?$'; then
    echo "Invalid version '$VERSION'. Expected something like 1.0.0." >&2
    exit 2
  fi
fi

resolve_latest_tag() {
  prefix="$1"
  releases="$(curl -fsSL "https://github.com/${REPO}/releases.atom")"
  tags="$(printf '%s' "$releases" | tr -d '\r' | grep -oE 'releases/tag/[A-Za-z0-9._-]+' | sed 's#releases/tag/##' || true)"
  tag="$(printf '%s\n' "$tags" | grep -E "^${prefix}[0-9]+\.[0-9]+\.[0-9]+$" | head -n 1 || true)"
  if [ -z "$tag" ]; then
    echo "Could not find a published release for tag prefix '${prefix}'. Pass --version x.y.z or install manually from the README." >&2
    exit 1
  fi
  printf '%s' "$tag"
}

if [ "$DRY_RUN" -ne 1 ] && ! command -v opencode >/dev/null 2>&1; then
  echo "The 'opencode' CLI was not found in PATH. Install OpenCode first, or rerun with --dry-run." >&2
  exit 1
fi

local_root="${HOME}/.config/opencode/plugins"
items=""

for key in $SELECTED; do
  case "$key" in
    go)
      prefix="go-usage-v"
      package_path="packages/opencode-go-usage"
      package_id="opencode-go-usage"
      label="OpenCode Go Usage"
      ;;
    spark)
      prefix="spark-v"
      package_path="packages/opencode-composer-spark"
      package_id="opencode-composer-spark"
      label="Spark Pet"
      ;;
  esac
  if [ -n "$VERSION" ]; then
    tag="${prefix}${CLEAN}"
  else
    tag="$(resolve_latest_tag "$prefix")"
  fi
  spec="github:${REPO}#${tag}::path:${package_path}"
  if [ -d "${local_root}/${package_id}" ]; then
    echo "Warning: found a local copy at ${local_root}/${package_id}. Remove or disable it before using the installed release, otherwise both may load with the same id." >&2
  fi
  items="${items}${label}|${tag}|${spec}
"
done

printf '%s' "$items" | while IFS='|' read -r label tag spec; do
  [ -n "$label" ] || continue
  echo "==> ${label} (${tag})"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "[dry-run] opencode plugin add \"${spec}\""
  else
    opencode plugin add "$spec"
  fi
done

echo ""
echo "Done. Next steps:"
echo "  1. Open OpenCode Desktop > Settings > Extensions > Plugins and approve/reload the plugin."
echo "  2. Use /go-usage to open Go limits, /spark to open Spark Pet."
echo "Docs: https://github.com/${REPO}/blob/main/docs/INSTALL.md"
