package server

import (
	"bytes"
	_ "embed"
	"net/http"
	"time"
)

//go:embed web/index.html
var frontend []byte

//go:embed web/project.schema.json
var schema []byte

// NewHandler serves the embedded planner and its project schema.
func NewHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", static(
		"index.html", "text/html; charset=utf-8", frontend,
	))
	mux.HandleFunc("GET /project.schema.json", static(
		"project.schema.json", "application/schema+json", schema,
	))
	return mux
}

func static(filename, contentType string, data []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeContent(w, r, filename, time.Time{}, bytes.NewReader(data))
	}
}
