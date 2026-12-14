package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestEmbeddedAssets(t *testing.T) {
	handler := NewHandler()
	for _, tc := range []struct {
		method, path, contentType, body string
		status                          int
	}{
		{
			"GET", "/", "text/html; charset=utf-8",
			"<title>Grundriss", http.StatusOK,
		},
		{
			"GET", "/project.schema.json", "application/schema+json",
			"\"const\": 3", http.StatusOK,
		},
		{"GET", "/styles.css", "text/css; charset=utf-8", ".canvas", http.StatusOK},
		{"GET", "/app.js", "text/javascript; charset=utf-8", "DOMContentLoaded", http.StatusOK},
		{"HEAD", "/", "text/html; charset=utf-8", "", http.StatusOK},
		{"GET", "/missing", "", "", http.StatusNotFound},
		{"POST", "/", "", "", http.StatusMethodNotAllowed},
	} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
		if w.Code != tc.status {
			t.Errorf(
				"%s %s: got status %d, want %d",
				tc.method, tc.path, w.Code, tc.status,
			)
		}
		contentType := w.Header().Get("Content-Type")
		if tc.contentType != "" && contentType != tc.contentType {
			t.Errorf(
				"%s %s: got content type %q, want %q",
				tc.method, tc.path, contentType, tc.contentType,
			)
		}
		if tc.body != "" && !strings.Contains(w.Body.String(), tc.body) {
			t.Errorf(
				"%s %s: missing body fragment %q", tc.method, tc.path, tc.body,
			)
		}
		if tc.method == "HEAD" && w.Body.Len() != 0 {
			t.Errorf("HEAD %s: unexpected response body", tc.path)
		}
	}
}
