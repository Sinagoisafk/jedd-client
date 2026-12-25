// Typed subset of Mojang's version JSON that JEDD actually uses.

export interface Rule {
  action: 'allow' | 'disallow'
  os?: { name?: string; arch?: string }
  features?: Record<string, boolean>
}

export interface DownloadInfo {
  url: string
  size: number
  sha1?: string
}

export interface LibArtifact {
  path: string
  url: string
  size: number
}

export interface Library {
  name?: string
  downloads?: {
    artifact?: LibArtifact
    classifiers?: Record<string, LibArtifact>
  }
  rules?: Rule[]
  extract?: { exclude?: string[] }
  natives?: Record<string, string>
}

export interface ArgumentValue {
  rules: Rule[]
  value: string | string[]
}

export interface VersionJson {
  id: string
  type: string
  mainClass: string
  arguments?: {
    game?: (string | ArgumentValue)[]
    jvm?: (string | ArgumentValue)[]
  }
  minecraftArguments?: string
  libraries: Library[]
  downloads?: {
    client?: DownloadInfo
    server?: DownloadInfo
    client_mappings?: DownloadInfo
  }
  assetIndex?: { id: string; url: string; totalSize: number }
  assets?: string
  javaVersion?: { majorVersion: number; component: string }
  inheritsFrom?: string
  releaseTime?: string
}

export interface MojangManifestEntry {
  id: string
  type: string
  releaseTime: string
  url: string
}

export interface MojangManifest {
  latest: { release: string; snapshot: string }
  versions: MojangManifestEntry[]
}

// Standard launcher rule evaluation: when rules exist, the LAST applicable
// rule wins; an entry with no rules is allowed. JEDD enables no features.
export function rulesAllow(rules: Rule[] | undefined, osName = 'windows'): boolean {
  if (!rules || rules.length === 0) return true
  const osArch = 'x64'
  const features: Record<string, boolean> = {}
  let result = false
  for (const rule of rules) {
    const osOk = !rule.os?.name || rule.os.name === osName
    const archOk = !rule.os?.arch || rule.os.arch === osArch
    const featOk =
      !rule.features ||
      Object.entries(rule.features).every(([k, v]) => (features[k] ?? false) === v)
    if (osOk && archOk && featOk) result = rule.action === 'allow'
  }
  return result
}
