export interface HlsVariant {
  bandwidth: number | null;
  averageBandwidth: number | null;
  resolution: string | null;
  codecs: string | null;
  name: string | null;
  url: string;
}

function parseAttributes(input: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g;

  for (const match of input.matchAll(pattern)) {
    const key = match[1];
    const rawValue = match[2];
    if (!key || rawValue === undefined) {
      continue;
    }

    const value = rawValue.trim().replace(/^"(.*)"$/, "$1");
    attributes.set(key, value);
  }

  return attributes;
}

function parseInteger(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Parses an HLS master playlist into its variant streams. Media playlists
 * (segments only) return an empty variant list.
 */
export function parseHlsVariants(
  playlist: string,
  baseUrl: string,
): HlsVariant[] {
  const variants: HlsVariant[] = [];
  let pending: Map<string, string> | null = null;

  for (const rawLine of playlist.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      pending = parseAttributes(line.slice("#EXT-X-STREAM-INF:".length));
      continue;
    }

    if (line.startsWith("#")) {
      continue;
    }

    if (!pending) {
      continue;
    }

    variants.push({
      bandwidth: parseInteger(pending.get("BANDWIDTH")),
      averageBandwidth: parseInteger(pending.get("AVERAGE-BANDWIDTH")),
      resolution: pending.get("RESOLUTION") ?? null,
      codecs: pending.get("CODECS") ?? null,
      name: pending.get("NAME") ?? null,
      url: new URL(line, baseUrl).toString(),
    });
    pending = null;
  }

  return variants;
}
