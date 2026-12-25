//go:build localworkshop && championship

package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"time"
)

// One private local job. Never expose the private catalog to Workshop routes.
// The operator supplies a frozen board, while the existing practice verifier
// independently derives the four conditions and reconstructs the terminal state.
func main() {
	if err := runChampionship(); err != nil {
		log.Fatal(err)
	}
}
func runChampionship() error {
	var job struct {
		RequestID string              `json:"requestId"`
		Match     runtimeServiceMatch `json:"match"`
		Sources   struct {
			Bottom string `json:"bottom"`
			Top    string `json:"top"`
		} `json:"sources"`
	}
	// Read one byte past the envelope cap so a complete JSON prefix at the
	// boundary cannot hide a truncated suffix. Keep the runtime clock separate.
	const envelope = 2 << 20
	const sourceBytes = 64 << 10
	var body []byte
	var err error
	done := make(chan struct{})
	go func() {
		body, err = io.ReadAll(io.LimitReader(os.Stdin, envelope+1))
		close(done)
	}()
	select {
	case <-time.After(4 * time.Minute):
		return errors.New("championship input stalled")
	case <-done:
	}
	if err != nil || len(body) > envelope || len(os.Args) != 2 || decodeStrictJSONUseNumber(body, &job) != nil || job.RequestID == "" ||
		len(job.Sources.Bottom) == 0 || len(job.Sources.Bottom) > sourceBytes ||
		len(job.Sources.Top) == 0 || len(job.Sources.Top) > sourceBytes ||
		!duelMatchID.MatchString(job.Match.MatchID) || practiceInitialPlayer(job.Match) == "" || !validateGoCanonicalArena(job.Match.ArenaVariant).OK {
		return errors.New("invalid championship job")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Minute)
	defer cancel()
	child := exec.CommandContext(ctx, "node", "--import", "tsx", "scripts/championship/runtime.mjs")
	child.Stdin = bytes.NewReader(body)
	child.Stderr = os.Stderr
	raw, err := child.Output()
	if err != nil || len(raw) > 32<<20 {
		return errors.New("championship runtime unavailable")
	}
	input := practiceRequest{RequestID: job.RequestID, Match: job.Match}
	if _, err = practiceChronicle(&input, raw); err != nil {
		return err
	}
	// Preserve original bytes including opaque JSON. A duplicate dispatch can
	// never replace completed evidence, even if the parent died mid-command.
	target := os.Args[1]
	f, err := os.CreateTemp(filepath.Dir(target), ".recording-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	defer f.Close()
	w := gzip.NewWriter(f)
	if _, err = w.Write(raw); err != nil {
		return err
	}
	if err = w.Close(); err != nil {
		return err
	}
	if err = f.Sync(); err != nil {
		return err
	}
	return os.Link(f.Name(), target)
}
