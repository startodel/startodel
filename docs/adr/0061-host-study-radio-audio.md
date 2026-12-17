# 61. Host study radio audio outside the image

## Status

Dropped. The study radio feature was removed from the application, including the hosted player, the host audio directory, and `NUXT_PUBLIC_LEARNING_RADIO`. This record is historical. It superseded [ADR 0059](0059-generate-study-music-in-the-browser.md) for the application player before removal.

## Context

The Study Radio needs audio chosen by the operator. Building recordings into the application mixes independently licensed files with the MIT software and ties a playlist edit to a deployment. Browser generation also makes staying within CPU and memory budgets part of playback.

## Decision

Use an optional, read-only host directory with a small versioned manifest and operator-provided MP3s. The same image works without the directory. The opt-in flag and Session apply to both catalog and audio; audio is streamed by manifest ID, not served from the public root. The desktop player uses one shuffled queue, with no audio request until playback is requested.

## Consequences

The operator manages audio rights, storage, permissions, and backups. New audio and an atomic manifest replacement do not require a build. Installations can use any compatible Docker host without a dependency on Dokploy, an object store or a generation service. Generator code may remain for offline experimentation but is not part of player delivery. The deployment instructions for the host directory were removed with the feature.
