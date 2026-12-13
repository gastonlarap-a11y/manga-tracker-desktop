package updates

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// Downloading the installer of a newer release and checking it against the
// digest the same release published. Ported from code-flow-go
// (backend/update/download.go), for a public repository: no token, and one
// SHA256SUMS.txt for every installer instead of a .sha256 beside each.

// releasesDownload is the only place an installer or its checksums are
// fetched from. The release's answer names the URLs; anything outside this
// repository's own downloads is refused before a request is made.
const releasesDownload = "https://github.com/" + Repository + "/releases/download/"

// InstallerName is the asset this system installs from, or "" where no
// installer ships (Linux, Intel macOS — see release.yml).
func InstallerName(goos string) string {
	switch goos {
	case "darwin":
		return "Manga-Tracker-macOS-AppleSilicon.dmg"
	case "windows":
		return "Manga-Tracker-Windows-Setup.exe"
	default:
		return ""
	}
}

// Progress is what the window is told while the installer arrives.
type Progress struct {
	Downloaded int64 `json:"downloaded"`
	Total      int64 `json:"total"`
	Done       bool  `json:"done"`
}

var (
	// ErrUnverified: there was no digest to check the installer against, or
	// it did not match. Nothing is left on disk either way.
	ErrUnverified = errors.New("the installer could not be verified")
	// ErrStale: the newest release is no longer the one the window offered.
	ErrStale = errors.New("the newest release changed since it was offered")
	// ErrNoInstaller: the release ships nothing for this system.
	ErrNoInstaller = errors.New("the release has no installer for this system")
)

const (
	// maxChecksums bounds the checksum file: three lines, a few hundred bytes.
	maxChecksums = 64 << 10
	// maxInstaller bounds the installer: 58 MB and 68 MB today.
	maxInstaller = 512 << 20
	chunkBytes   = 64 << 10
	// progressEvery is how much has to arrive between two progress events.
	progressEvery = 1 << 20
	// downloadTimeout bounds the whole download, a minute per 4 MB on a slow
	// line being far past anything that is merely slow.
	downloadTimeout = 15 * time.Minute
)

// Downloader fetches and verifies the installer for one system.
type Downloader struct {
	Client   *http.Client
	Endpoint string
	GOOS     string
	// Dir is where the installer is written: the app's data directory, not
	// the person's Downloads folder, and emptied on the next launch.
	Dir string
	// Progress hears about the transfer; nil tells nobody.
	Progress func(Progress)
	// Origin replaces releasesDownload in tests, which serve the files
	// themselves. Empty means the real one.
	Origin string
}

// DownloadClient is the client for the installer: no overall timeout, which
// would cut a large download on a slow line, but a bounded wait for headers.
// The context bounds the rest.
func DownloadClient() *http.Client {
	return &http.Client{
		Transport: &http.Transport{
			Proxy:                 http.ProxyFromEnvironment,
			ResponseHeaderTimeout: 30 * time.Second,
			DisableKeepAlives:     true,
		},
	}
}

// Download fetches the installer of release `tag` for this system, verifies
// it and answers its path.
//
// The digest is read first, from the release, before a byte of the installer
// is requested: a release with no checksum is refused without downloading 60
// MB to then delete them, and what the bytes are checked against never comes
// from the window. A mismatch deletes the file.
func (d Downloader) Download(ctx context.Context, tag string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, downloadTimeout)
	defer cancel()

	name := InstallerName(d.GOOS)
	if name == "" {
		return "", ErrNoInstaller
	}
	release, err := fetchRelease(ctx, d.Client, d.Endpoint)
	if err != nil {
		return "", err
	}
	if release.TagName != tag {
		return "", ErrStale
	}
	installer := assetNamed(release, name)
	if installer == nil {
		return "", ErrNoInstaller
	}
	sums := assetNamed(release, ChecksumsName)
	if sums == nil {
		return "", fmt.Errorf("%w: the release publishes no %s", ErrUnverified, ChecksumsName)
	}
	origin := d.Origin
	if origin == "" {
		origin = releasesDownload
	}
	for _, asset := range []*Asset{installer, sums} {
		if !strings.HasPrefix(asset.URL, origin+tag+"/") {
			return "", fmt.Errorf("%w: %s is not a download of this release", ErrUnverified, asset.Name)
		}
	}

	expected, err := d.expectedDigest(ctx, sums.URL, name)
	if err != nil {
		return "", err
	}

	if err := os.MkdirAll(d.Dir, 0o700); err != nil {
		return "", fmt.Errorf("preparing %s: %w", d.Dir, err)
	}
	// Writes and deletes go through the root, so a symlink planted under that
	// name cannot send the bytes elsewhere.
	root, err := os.OpenRoot(d.Dir)
	if err != nil {
		return "", fmt.Errorf("opening %s: %w", d.Dir, err)
	}
	defer root.Close()

	written, err := d.fetchToFile(ctx, installer.URL, root, name)
	if err != nil {
		_ = root.Remove(name)
		return "", err
	}
	if subtle.ConstantTimeCompare(written, expected) != 1 {
		if removeErr := root.Remove(name); removeErr != nil {
			return "", fmt.Errorf("%w: %s does not match its published digest, and could not be deleted: %v",
				ErrUnverified, name, removeErr)
		}
		return "", fmt.Errorf("%w: %s does not match its published digest and was deleted", ErrUnverified, name)
	}
	return filepath.Join(d.Dir, name), nil
}

func assetNamed(release Release, name string) *Asset {
	for index := range release.Assets {
		if release.Assets[index].Name == name {
			return &release.Assets[index]
		}
	}
	return nil
}

func (d Downloader) expectedDigest(ctx context.Context, url, name string) ([]byte, error) {
	response, err := d.get(ctx, url)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnverified, err)
	}
	defer response.Body.Close()
	content, err := io.ReadAll(io.LimitReader(response.Body, maxChecksums))
	if err != nil {
		return nil, fmt.Errorf("%w: reading %s: %v", ErrUnverified, ChecksumsName, err)
	}
	recorded, found := DigestFor(string(content), name)
	if !found {
		return nil, fmt.Errorf("%w: %s records no digest for %s", ErrUnverified, ChecksumsName, name)
	}
	expected, err := hex.DecodeString(strings.TrimSpace(recorded))
	if err != nil || len(expected) != sha256.Size {
		return nil, fmt.Errorf("%w: %s holds no SHA-256 digest for %s", ErrUnverified, ChecksumsName, name)
	}
	return expected, nil
}

func (d Downloader) get(ctx context.Context, url string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("building the request: %w", err)
	}
	request.Header.Set("User-Agent", userAgent)
	response, err := d.Client.Do(request)
	if err != nil {
		return nil, fmt.Errorf("downloading %s: %w", url, err)
	}
	if response.StatusCode != http.StatusOK {
		response.Body.Close()
		return nil, fmt.Errorf("downloading %s: GitHub answered %s", url, response.Status)
	}
	return response, nil
}

// fetchToFile streams the installer to disk, hashing it on the way past.
func (d Downloader) fetchToFile(ctx context.Context, url string, root *os.Root, name string) ([]byte, error) {
	response, err := d.get(ctx, url)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()

	file, err := root.Create(name)
	if err != nil {
		return nil, fmt.Errorf("creating %s: %w", name, err)
	}
	digest, err := d.copyWithProgress(file, response.Body, response.ContentLength)
	// Closed before anything looks at it: on Windows an open file cannot be
	// deleted, and a mismatch deletes it.
	if closeErr := file.Close(); closeErr != nil && err == nil {
		err = fmt.Errorf("finishing %s: %w", name, closeErr)
	}
	if err != nil {
		return nil, err
	}
	return digest, nil
}

func (d Downloader) copyWithProgress(dst io.Writer, src io.Reader, total int64) ([]byte, error) {
	hash := sha256.New()
	buffer := make([]byte, chunkBytes)
	var downloaded, reported int64
	for {
		read, err := src.Read(buffer)
		if read > 0 {
			if downloaded+int64(read) > maxInstaller {
				return nil, fmt.Errorf("the installer is larger than %d bytes", int64(maxInstaller))
			}
			chunk := buffer[:read]
			if _, writeErr := dst.Write(chunk); writeErr != nil {
				return nil, fmt.Errorf("writing the installer: %w", writeErr)
			}
			_, _ = hash.Write(chunk) // a hash.Hash never fails, by contract
			downloaded += int64(read)
			if downloaded-reported >= progressEvery {
				reported = downloaded
				d.emit(Progress{Downloaded: downloaded, Total: total})
			}
		}
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("downloading the installer: %w", err)
		}
	}
	// Always, with done set: it is what moves the window off "Descargando…",
	// and a small file must not leave the bar stuck.
	d.emit(Progress{Downloaded: downloaded, Total: downloaded, Done: true})
	return hash.Sum(nil), nil
}

func (d Downloader) emit(progress Progress) {
	if d.Progress != nil {
		d.Progress(progress)
	}
}

// CleanDownloads removes what an earlier update left in dir: an installer
// already run, or one whose restart never came.
func CleanDownloads(dir string) {
	_ = os.RemoveAll(dir)
}
