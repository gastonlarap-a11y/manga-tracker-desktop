package updates

import "testing"

func TestDigestForPicksTheLineOfTheAsset(t *testing.T) {
	t.Parallel()
	sums := "aaaa  Manga-Tracker-macOS-AppleSilicon.dmg\n" +
		"bbbb *Manga-Tracker-Windows-Setup.exe\n" +
		"cccc  artifacts/Other.zip\n"
	cases := []struct {
		name, asset, want string
		found             bool
	}{
		{"plain entry", "Manga-Tracker-macOS-AppleSilicon.dmg", "aaaa", true},
		{"binary marker", "Manga-Tracker-Windows-Setup.exe", "bbbb", true},
		{"recorded with a directory", "Other.zip", "cccc", true},
		{"case is not a difference", "manga-tracker-windows-setup.EXE", "bbbb", true},
		{"absent", "Missing.dmg", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			got, found := DigestFor(sums, tc.asset)
			if got != tc.want || found != tc.found {
				t.Errorf("DigestFor(%q) = %q, %v; want %q, %v", tc.asset, got, found, tc.want, tc.found)
			}
		})
	}
}

func TestDigestForIgnoresALineWithoutAName(t *testing.T) {
	t.Parallel()
	if _, found := DigestFor("aaaa\n", "Manga-Tracker-Windows-Setup.exe"); found {
		t.Error("a digest with no name was taken as the installer's")
	}
}
