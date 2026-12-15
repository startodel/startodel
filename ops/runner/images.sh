# Shared by host setup, smoke tests and CI. The drift test checks these
# references against the Runner contract and the Runner Dockerfile.
node_image='node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f'
python_image='python:3.15.3-slim-bookworm@sha256:703fe652e2a2e47adbeaad9e7513221004a80f013c7c2e01a5ddccf2854c43cc'
if [[ ! $node_image =~ ^node:[^@[:space:]]+@sha256:[a-f0-9]{64}$ ||
      ! $python_image =~ ^python:[^@[:space:]]+@sha256:[a-f0-9]{64}$ ]]; then
  echo "Expected digest-pinned Node and Python images." >&2
  exit 1
fi
