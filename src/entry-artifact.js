// Build for a Claude artifact: shared marks via the artifact's `db` capability.
import { start } from './main.js';
import { createArtifactAdapter } from './storage/artifact.js';
start([createArtifactAdapter]);
