package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTrialEvidenceRejectsUntrustedRequests(t *testing.T) {
	const token = "private-server-token"
	t.Setenv("COWARDS_GO_BACKEND_INTERNAL_TOKEN", token)
	const valid = `{"seasonId":"season:test","revisionIds":["revision:one","revision:two"],"evaluationInstant":"2026-12-13T00:00:00.000Z"}`
	handler := (&LiveServer{}).routes()
	for _, tc := range []struct {
		name   string
		token  string
		body   string
		status int
	}{
		{"anonymous", "", valid, http.StatusForbidden},
		{"wrong token", "wrong", valid, http.StatusForbidden},
		{"caller claims authority", token, valid[:len(valid)-1] + `,"authority":"fixture"}`, http.StatusBadRequest},
		{"duplicate revision", token, strings.Replace(valid, "revision:two", "revision:one", 1), http.StatusBadRequest},
		{"duplicate key", token, valid[:len(valid)-1] + `,"seasonId":"season:test"}`, http.StatusBadRequest},
		{"invalid time", token, strings.Replace(valid, ".000Z", "Z", 1), http.StatusBadRequest},
		{"oversize", token, valid + strings.Repeat(" ", 8192), http.StatusBadRequest},
		{"no eligible deployment", token, valid, http.StatusServiceUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/internal/integrity/trial-evidence", strings.NewReader(tc.body))
			request.Header.Set("X-Cowards-Internal-Token", tc.token)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != tc.status || response.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unexpected status or cache policy: %v", response)
			}
			for _, private := range []string{token, "revision:one", "fixture", "season:test"} {
				if strings.Contains(response.Body.String(), private) {
					t.Fatal("reflected a private request value")
				}
			}
		})
	}
}
