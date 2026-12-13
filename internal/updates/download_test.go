package updates

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

const testTag = "v0.1.27"

// releaseServer serves a release with the given installer bytes and sums, and
// records which paths were asked for.
type releaseServer struct {
	*httptest.Server
	mu    sync.Mutex
	asked []string
}

func (s *releaseServer) requested(path string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, asked := range s.asked {
		if asked == path {
			return true
		}
	}
	return false
}

func newReleaseServer(t *testing.T, tag string, installer []byte, sums string, assets func(base string) string) *releaseServer {
	t.Helper()
	server := &releaseServer{}
	server.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		server.mu.Lock()
		server.asked = append(server.asked, r.URL.Path)
		server.mu.Unlock()
		switch r.URL.Path {
		case "/latest":
			fmt.Fprintf(w, `{"tag_name":%q,"assets":[%s]}`, tag, assets(server.URL))
		case "/dl/" + tag + "/" + ChecksumsName:
			_, _ = w.Write([]byte(sums))
		case "/dl/" + tag + "/Manga-Tracker-macOS-AppleSilicon.dmg":
			_, _ = w.Write(installer)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	return server
}

func bothAssets(tag string) func(base string) string {
	return func(base string) string {
		return fmt.Sprintf(
			`{"name":"Manga-Tracker-macOS-AppleSilicon.dmg","browser_download_url":"%[1]s/dl/%[2]s/Manga-Tracker-macOS-AppleSilicon.dmg"},`+
				`{"name":%[3]q,"browser_download_url":"%[1]s/dl/%[2]s/%[3]s"}`,
			base, tag, ChecksumsName)
	}
}

func sumsFor(content []byte) string {
	digest := sha256.Sum256(content)
	return hex.EncodeToString(digest[:]) + "  Manga-Tracker-macOS-AppleSilicon.dmg\n" +
		"0000000000000000000000000000000000000000000000000000000000000000  Manga-Tracker-Windows-Setup.exe\n"
}

func downloader(server *releaseServer, dir string, progress func(Progress)) Downloader {
	return Downloader{
		Client:   server.Client(),
		Endpoint: server.URL + "/latest",
		GOOS:     "darwin",
		Dir:      dir,
		Progress: progress,
		Origin:   server.URL + "/dl/",
	}
}

func TestDownloadVerifiesTheInstallerAgainstThePublishedDigest(t *testing.T) {
	t.Parallel()
	installer := []byte("the new app")
	server := newReleaseServer(t, testTag, installer, sumsFor(installer), bothAssets(testTag))
	dir := filepath.Join(t.TempDir(), "updates")
	var last Progress

	path, err := downloader(server, dir, func(p Progress) { last = p }).Download(context.Background(), testTag)
	if err != nil {
		t.Fatalf("Download() error = %v", err)
	}
	if path != filepath.Join(dir, "Manga-Tracker-macOS-AppleSilicon.dmg") {
		t.Errorf("Download() = %q", path)
	}
	written, err := os.ReadFile(path)
	if err != nil || string(written) != string(installer) {
		t.Errorf("installer on disk = %q, %v", written, err)
	}
	if !last.Done || last.Downloaded != int64(len(installer)) {
		t.Errorf("last progress = %+v, want done with every byte", last)
	}
}

func TestDownloadDeletesAnInstallerThatDoesNotMatch(t *testing.T) {
	t.Parallel()
	server := newReleaseServer(t, testTag, []byte("tampered"), sumsFor([]byte("the new app")), bothAssets(testTag))
	dir := t.TempDir()

	_, err := downloader(server, dir, nil).Download(context.Background(), testTag)
	if !errors.Is(err, ErrUnverified) {
		t.Fatalf("Download() error = %v, want ErrUnverified", err)
	}
	if _, statErr := os.Stat(filepath.Join(dir, "Manga-Tracker-macOS-AppleSilicon.dmg")); !os.IsNotExist(statErr) {
		t.Errorf("a rejected installer was left on disk (%v)", statErr)
	}
}

func TestDownloadRefusesBeforeFetchingWhenThereIsNothingToCheckAgainst(t *testing.T) {
	t.Parallel()
	onlyInstaller := func(base string) string {
		return fmt.Sprintf(`{"name":"Manga-Tracker-macOS-AppleSilicon.dmg","browser_download_url":"%s/dl/%s/Manga-Tracker-macOS-AppleSilicon.dmg"}`, base, testTag)
	}
	server := newReleaseServer(t, testTag, []byte("x"), "", onlyInstaller)

	_, err := downloader(server, t.TempDir(), nil).Download(context.Background(), testTag)
	if !errors.Is(err, ErrUnverified) {
		t.Fatalf("Download() error = %v, want ErrUnverified", err)
	}
	if server.requested("/dl/" + testTag + "/Manga-Tracker-macOS-AppleSilicon.dmg") {
		t.Error("the installer was downloaded with no checksum to check it against")
	}
}

func TestDownloadRefusesAURLOutsideTheReleaseDownloads(t *testing.T) {
	t.Parallel()
	elsewhere := func(base string) string {
		return fmt.Sprintf(
			`{"name":"Manga-Tracker-macOS-AppleSilicon.dmg","browser_download_url":"%[1]s/elsewhere/x.dmg"},`+
				`{"name":%[3]q,"browser_download_url":"%[1]s/dl/%[2]s/%[3]s"}`, base, testTag, ChecksumsName)
	}
	server := newReleaseServer(t, testTag, []byte("x"), sumsFor([]byte("x")), elsewhere)

	_, err := downloader(server, t.TempDir(), nil).Download(context.Background(), testTag)
	if !errors.Is(err, ErrUnverified) {
		t.Fatalf("Download() error = %v, want ErrUnverified", err)
	}
	if server.requested("/elsewhere/x.dmg") {
		t.Error("an installer outside this release's downloads was fetched")
	}
}

func TestDownloadRefusesAReleaseOtherThanTheOneOffered(t *testing.T) {
	t.Parallel()
	server := newReleaseServer(t, "v0.1.28", []byte("x"), sumsFor([]byte("x")), bothAssets("v0.1.28"))

	_, err := downloader(server, t.TempDir(), nil).Download(context.Background(), testTag)
	if !errors.Is(err, ErrStale) {
		t.Fatalf("Download() error = %v, want ErrStale", err)
	}
}

func TestDownloadHasNothingForASystemWithNoInstaller(t *testing.T) {
	t.Parallel()
	server := newReleaseServer(t, testTag, []byte("x"), sumsFor([]byte("x")), bothAssets(testTag))
	d := downloader(server, t.TempDir(), nil)
	d.GOOS = "linux"

	if _, err := d.Download(context.Background(), testTag); !errors.Is(err, ErrNoInstaller) {
		t.Fatalf("Download() error = %v, want ErrNoInstaller", err)
	}
}
