package updates

import "strings"

// Reading the SHA256SUMS.txt a release publishes: what `sha256sum` writes, one
// entry per line — the hex digest, whitespace, then the name, with GNU's `*`
// binary marker in front of it when hashed in binary mode. Ported from
// code-flow-go (backend/update/digest.go).

// ChecksumsName is the file every release publishes beside its installers
// (release.yml, "Checksum the installers").
const ChecksumsName = "SHA256SUMS.txt"

type digestEntry struct {
	digest string
	name   string
}

// DigestFor returns the digest recorded for an asset, and whether one was.
//
// The release's file names every installer, so the name has to match: picking
// the wrong line would check the right bytes against the wrong expectation.
// Only the last path segment is compared, case-insensitively — a checksum
// recorded from inside a directory names it that way.
func DigestFor(content, assetName string) (string, bool) {
	want := strings.ToLower(assetName)
	for _, entry := range parseDigestFile(content) {
		if strings.ToLower(lastSegment(entry.name)) == want {
			return entry.digest, true
		}
	}
	return "", false
}

func parseDigestFile(content string) []digestEntry {
	lines := strings.Split(content, "\n")
	entries := make([]digestEntry, 0, len(lines))
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		// Split on the first whitespace run only: a name may contain spaces.
		digest, rest, found := cutOnWhitespace(trimmed)
		if !found {
			continue
		}
		entries = append(entries, digestEntry{
			digest: digest,
			name:   strings.TrimPrefix(strings.TrimSpace(rest), "*"),
		})
	}
	return entries
}

func cutOnWhitespace(line string) (before, after string, found bool) {
	for i := 0; i < len(line); i++ {
		if line[i] == ' ' || line[i] == '\t' {
			return line[:i], strings.TrimLeft(line[i:], " \t"), true
		}
	}
	return line, "", false
}

// lastSegment drops any recorded directory, with either separator.
func lastSegment(name string) string {
	if i := strings.LastIndexAny(name, `/\`); i >= 0 {
		return name[i+1:]
	}
	return name
}
