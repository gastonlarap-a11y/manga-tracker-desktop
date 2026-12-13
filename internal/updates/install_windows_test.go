//go:build windows

package updates

import "testing"

func TestPsQuoteKeepsAPathLiteral(t *testing.T) {
	t.Parallel()
	got := psQuote(`C:\Users\O'Neil\AppData\Local\MangaTracker\updates\Setup.exe`)
	want := `'C:\Users\O''Neil\AppData\Local\MangaTracker\updates\Setup.exe'`
	if got != want {
		t.Errorf("psQuote() = %s, want %s", got, want)
	}
}
