import { CLIENTS } from './clients.js'
import { copyFor, hubCopy } from './copy.js'
import {
  BEFORE_CONNECTING,
  CAPABILITIES,
  DATA_ACCESS,
  LISTING_INTRO,
  LISTING_ONE_LINER
} from './listing.js'
import { MCP_SERVER_URL, integrationPath } from './setup.js'
import { USE_CASES } from './use-cases.js'

export const MANIFEST_VERSION = 1

export const buildManifest = () => ({
  version: MANIFEST_VERSION,
  mcpServerUrl: MCP_SERVER_URL,
  listing: {
    oneLiner: LISTING_ONE_LINER,
    intro: LISTING_INTRO,
    capabilities: CAPABILITIES,
    dataAccess: DATA_ACCESS,
    beforeConnecting: BEFORE_CONNECTING
  },
  hub: { copy: hubCopy() },
  clients: CLIENTS.map(({ id, label }) => ({
    id,
    label,
    path: integrationPath(id),
    copy: copyFor(id)
  })),
  useCases: USE_CASES
})

export const serializeManifest = () =>
  `${JSON.stringify(buildManifest(), null, 2)}\n`
