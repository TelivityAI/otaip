#!/usr/bin/env bash
#
# Guard against committing real secrets, API keys, tokens, private keys, or
# non-placeholder auth header literals to the public OTAIP repository.
#
# Override a verified false positive by adding `secret-scan-allow` on the same
# line (or adjusting the pattern below if a rule is overly broad).
#
# Run locally: pnpm run check:no-secrets
set -euo pipefail

# Restrict the scan to tracked files, excluding this script (it necessarily
# contains the regex patterns) and the lockfile.
exclude=(':(exclude)scripts/check-no-secrets.sh' ':(exclude)pnpm-lock.yaml')

# Exclude test files only for header-literal checks where synthetic test values
# (e.g. "sig-123") are expected.
non_test_exclude=(
  "${exclude[@]}"
  ':(exclude)**/__tests__/**'
  ':(exclude)**/*.test.*'
  ':(exclude)**/*.spec.*'
)

found=0

scan_patterns() {
  local flags="$1" pattern="$2" label="$3"
  shift 3
  local hits
  # `|| true` so a no-match (git grep exit 1) does not trip `set -e`.
  hits=$(git grep $flags -nI -E -e "$pattern" -- "$@" 2>/dev/null || true)
  hits=$(printf '%s\n' "$hits" | grep -v 'secret-scan-allow' || true)
  if [ -n "$hits" ]; then
    echo "::error::$label matching '$pattern' found:"
    printf '%s\n' "$hits"
    found=1
  fi
}

# High-confidence provider key / token prefixes and PEM blocks across all tracked files.
secret_patterns=(
  'AKIA[0-9A-Z]{16}'
  'ASIA[0-9A-Z]{16}'
  'gh[pousr]_[A-Za-z0-9]{36,}'
  'github_pat_[A-Za-z0-9_]{22,}'
  'sk_live_[A-Za-z0-9]{16,}'
  'rk_live_[A-Za-z0-9]{16,}'
  'xox[baprs]-[A-Za-z0-9-]{10,}'
  'sk-ant-api[0-9]{2}-[A-Za-z0-9_-]{20,}'
  '-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----'
)

for p in "${secret_patterns[@]}"; do
  scan_patterns "" "$p" "Potential secret" "${exclude[@]}"
done

# Non-placeholder signature/token/api-key header literals in non-test files
# (including committed JSON fixtures). Allows `[REDACTED]`, empty strings, and
# obvious placeholders.
header_literal_re='["'"'"']?(x-signature|x-token|api-key|x-api-key|x-holibob-signature)["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9+/=._-]{16,}["'"'"']'
header_hits=$(git grep -i -nI -E -e "$header_literal_re" -- "${non_test_exclude[@]}" 2>/dev/null || true)
header_hits=$(printf '%s\n' "$header_hits" | grep -v 'secret-scan-allow' || true)
header_hits=$(printf '%s\n' "$header_hits" | grep -ivE '\[(REDACTED|placeholder)\]|your[_-]|example|replace[_-]|placeholder|test[_-]?(key|sig|token)|dummy|mock[_-]|fake[_-]|changeme|0{16,}|x{16,}' || true)
if [ -n "$header_hits" ]; then
  echo "::error::Potential non-placeholder auth header literal found:"
  printf '%s\n' "$header_hits"
  found=1
fi

# Hardcoded password/secret/api_secret assignments with long non-placeholder literals
# in non-test files.
cred_re='["'"'"']?(password|api_secret|apiSecret|client_secret|clientSecret)["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][A-Za-z0-9+/=._-]{16,}["'"'"']'
cred_hits=$(git grep -i -nI -E -e "$cred_re" -- "${non_test_exclude[@]}" 2>/dev/null || true)
cred_hits=$(printf '%s\n' "$cred_hits" | grep -v 'secret-scan-allow' || true)
cred_hits=$(printf '%s\n' "$cred_hits" | grep -ivE '\[(REDACTED|placeholder)\]|your[_-]|example|replace[_-]|placeholder|test[_-]?(secret|pass)|dummy|mock[_-]|fake[_-]|changeme|process\.env' || true)
if [ -n "$cred_hits" ]; then
  echo "::error::Potential hardcoded credential literal found:"
  printf '%s\n' "$cred_hits"
  found=1
fi

if [ "$found" -ne 0 ]; then
  echo ""
  echo "Blocked from the public OTAIP repo: potential secret or non-placeholder credential."
  echo "Remove the secret, replace it with [REDACTED] or an env var placeholder, or"
  echo "mark a verified false positive with 'secret-scan-allow' on the same line."
  exit 1
fi

echo "check:no-secrets — clean"
